import type pg from 'pg'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { z } from 'zod'
import { defineAction, runAction } from '../src/actions/action.js'
import type { AppContext } from '../src/context.js'
import { withTransaction } from '../src/db/pool.js'
import { readingOnce } from '../src/db/readOnce.js'
import { createTestContext } from './helpers.js'

let ctx: AppContext
let db: pg.Pool
/** How many times the database was really asked something. */
let asked = 0

const COUNT = 'SELECT n FROM read_once_test WHERE id = $1'
const ADD = 'UPDATE read_once_test SET n = n + 1 WHERE id = $1'

const read = async (id = 1) => (await db.query<{ n: number }>(COUNT, [id])).rows[0]!.n
const add = () => db.query(ADD, [1])

beforeAll(async () => {
  ctx = await createTestContext()
  db = ctx.db
  await db.query('DROP TABLE IF EXISTS read_once_test')
  await db.query('CREATE TABLE read_once_test (id int, n int)')
  db.on('acquire', () => asked++)
})
beforeEach(async () => {
  await db.query('TRUNCATE read_once_test')
  await db.query('INSERT INTO read_once_test VALUES (1, 0), (2, 20)')
  asked = 0
})
afterAll(async () => {
  await db.query('DROP TABLE read_once_test')
  await db.end()
})

describe('reading once', () => {
  it('asks the same question once, one after another or at the same time', async () => {
    const seen = await readingOnce(async () => [
      await read(),
      ...(await Promise.all([read(), read()])),
    ])
    expect(seen).toEqual([0, 0, 0])
    expect(asked).toBe(1)
  })

  it('asks again for other values', async () => {
    expect(await readingOnce(async () => [await read(1), await read(2)])).toEqual([0, 20])
    expect(asked).toBe(2)
  })

  it('gives each caller rows of its own', async () => {
    await readingOnce(async () => {
      const first = await db.query<{ n: number }>(COUNT, [1])
      first.rows[0]!.n = 99
      first.rows.pop()
      expect(await read()).toBe(0)
    })
  })

  it.each([
    ['a write', add],
    ['a transaction', () => withTransaction(db, (client) => client.query(ADD, [1]))],
    [
      'a write inside a WITH',
      () => db.query(`WITH added AS (${ADD} RETURNING n) SELECT n FROM added`, [1]),
    ],
  ])('reads afresh after %s', async (_name, write) => {
    const seen = await readingOnce(async () => {
      const before = await read()
      await write()
      return [before, await read()]
    })
    expect(seen).toEqual([0, 1])
  })

  it('passes a failure on to everyone who asked', async () => {
    const broken = () => db.query('SELECT nothing FROM nowhere_at_all')
    await readingOnce(async () => {
      const results = await Promise.allSettled([broken(), broken()])
      expect(results.map((result) => result.status)).toEqual(['rejected', 'rejected'])
    })
  })

  it('shares nothing between requests, or with work one leaves running', async () => {
    let later!: Promise<number>
    let answered!: () => void
    const over = new Promise<void>((resolve) => (answered = resolve))
    await readingOnce(async () => {
      expect(await read()).toBe(0)
      later = over.then(() => read())
    })
    await add()
    answered()
    expect(await later).toBe(1)
    expect(await readingOnce(() => read())).toBe(1)
  })

  it('shares nothing outside a request', async () => {
    await read()
    await read()
    expect(asked).toBe(2)
  })
})

describe('running an action', () => {
  const twice = (scope: 'read' | 'write') =>
    defineAction({
      name: 'read_twice',
      title: 'Read twice',
      description: 'Reads the same row twice.',
      input: z.object({}),
      scope,
      surface: 'app',
      run: async () => [await read(), await read()],
    })

  it.each([
    ['once in an action that only reads', 'read', 1],
    ['every time in one that writes', 'write', 2],
  ] as const)('asks %s', async (_name, scope, times) => {
    expect(await runAction(ctx, twice(scope), {})).toEqual([0, 0])
    expect(asked).toBe(times)
  })
})
