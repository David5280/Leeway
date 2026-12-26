// The migration that sorts the quick questions kept so far into
// conversations (055): one for each sitting, named after its first question,
// with every message kept as it was, and the topics already there untouched.

import { copyFile, mkdtemp, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { migrate } from '../src/db/migrate.js'
import { conversationTitle, listConversations } from '../src/domain/chat/conversations.js'
import { listMessages } from '../src/domain/chat/store.js'
import { createTestContext, resetData } from './helpers.js'

const MIGRATION = '055_chat_conversations.sql'

let ctx: Awaited<ReturnType<typeof createTestContext>>
let dir: string

/** A fresh database as an install has it before this migration. */
beforeEach(async () => {
  await ctx.db.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;')
  await migrate(ctx.db, dir)
})
beforeAll(async () => {
  ctx = await createTestContext()
  dir = await mkdtemp(join(tmpdir(), 'leeway-before-conversations-'))
  const migrations = fileURLToPath(new URL('../migrations', import.meta.url))
  for (const file of (await readdir(migrations)).filter((name) => name < MIGRATION)) {
    await copyFile(join(migrations, file), join(dir, file))
  }
})
afterAll(async () => {
  // Leave the database whole for the next file, whatever happened here.
  await migrate(ctx.db)
  await resetData(ctx.db)
  await ctx.db.end()
  await rm(dir, { recursive: true, force: true })
})

/** Keeps a message as Chat did before: in a topic, or as a quick question. */
async function said(role: 'user' | 'assistant', text: string, at: string, topicId?: string) {
  const { rows } = await ctx.db.query<{ id: string }>(
    `INSERT INTO chat_messages (role, text, created_at, topic_id) VALUES ($1, $2, $3, $4)
     RETURNING id::text`,
    [role, text, at, topicId ?? null],
  )
  return rows[0]!.id
}

/** A question with its answer, kept at one time, as Chat kept them. */
async function asked(question: string, at: string, topicId?: string) {
  await said('user', question, at, topicId)
  return said('assistant', `${question} Yes.`, at, topicId)
}

async function topic(title: string, pinned: boolean, at: string): Promise<string> {
  const { rows } = await ctx.db.query<{ id: string }>(
    'INSERT INTO chat_topics (title, pinned, created_at) VALUES ($1, $2, $3) RETURNING id',
    [title, pinned, at],
  )
  return rows[0]!.id
}

/** Every message but where it belongs, to compare before and after. */
const everyMessage = async () =>
  (await ctx.db.query('SELECT id, role, text, created_at FROM chat_messages ORDER BY id')).rows

/** Each conversation after the migration, by name, with the questions in it, latest first. */
async function sorted() {
  const conversations = await listConversations(ctx.db)
  return Promise.all(
    conversations.map(async ({ id, title }) => {
      const messages = await listMessages(ctx.db, id)
      return [title, messages.filter(({ role }) => role === 'user').map(({ text }) => text)]
    }),
  )
}

describe('055_chat_conversations', () => {
  it('makes each sitting a conversation, losing and changing no message', async () => {
    const trip = await topic('Trip to Lisbon', true, '2026-12-01T09:00:00Z')
    await asked('What about hotels?', '2026-12-01T09:00:00Z', trip)
    // Three sittings, with a question in the topic asked in the middle of one.
    await asked('How am I doing?', '2026-12-02T10:00:00Z')
    await asked('And last month?', '2026-12-02T10:29:59Z')
    await asked('Flights?', '2026-12-02T10:35:00Z', trip)
    await asked('What about rent?', '2026-12-02T10:50:00Z')
    await asked('Can I afford a bike?', '2026-12-02T11:20:00Z')
    await asked('Any bills?', '2026-12-05T08:00:00Z')
    const before = await everyMessage()

    // It is the first to run of those the install does not have yet.
    expect((await migrate(ctx.db))[0]).toBe(MIGRATION)
    expect(await everyMessage()).toEqual(before)
    expect(await sorted()).toEqual([
      ['Trip to Lisbon', ['What about hotels?', 'Flights?']],
      ['Any bills?', ['Any bills?']],
      // Exactly 30 minutes after "What about rent?", so a new sitting.
      ['Can I afford a bike?', ['Can I afford a bike?']],
      ['How am I doing?', ['How am I doing?', 'And last month?', 'What about rent?']],
    ])
    const [pinned, bills] = await listConversations(ctx.db)
    expect(pinned).toMatchObject({ id: trip, pinned: true })
    expect(bills).toMatchObject({ pinned: false, createdAt: '2026-12-05T08:00:00.000Z' })
  })

  it('names each as Chat names one now', async () => {
    const questions = [
      '  Saving   for\nthe wedding? ',
      `How much should I put toward ${'the car loan '.repeat(6)}`,
      'x'.repeat(80),
      'y'.repeat(60),
      `${'z'.repeat(58)} zz`,
    ]
    for (const [day, question] of questions.entries()) {
      await asked(question, `2026-12-0${day + 1}T10:00:00Z`)
    }
    await migrate(ctx.db)
    const titles = (await listConversations(ctx.db)).map(({ title }) => title)
    expect(titles.reverse()).toEqual(questions.map(conversationTitle))
  })

  it('keeps an answer with its question, and a change with its answer', async () => {
    // Answered 40 minutes after it was asked: still one exchange.
    await said('user', 'Slow one?', '2026-12-01T10:00:00Z')
    const answer = await said('assistant', 'Done.', '2026-12-01T10:40:00Z')
    await ctx.db.query(
      `INSERT INTO chat_changes (message_id, action, input, title, lines, created_at)
       VALUES ($1, 'update_category', '{}', 'Change a budget', '[]', now())`,
      [answer],
    )
    await migrate(ctx.db)
    expect(await sorted()).toEqual([['Slow one?', ['Slow one?']]])
    const { rows } = await ctx.db.query('SELECT message_id::text AS id FROM chat_changes')
    expect(rows).toEqual([{ id: answer }])
  })

  it('names a sitting with no words to go by', async () => {
    await said('assistant', 'Hello.', '2026-12-01T10:00:00Z')
    await asked('   ', '2026-12-02T10:00:00Z')
    await migrate(ctx.db)
    const titles = (await listConversations(ctx.db)).map(({ title }) => title)
    expect(titles).toEqual(['Conversation', 'Conversation'])
  })

  it('does nothing to an install with no questions, and lets none be left out later', async () => {
    await migrate(ctx.db)
    expect(await listConversations(ctx.db)).toEqual([])
    await expect(
      ctx.db.query(`INSERT INTO chat_messages (role, text) VALUES ('user', 'Lost?')`),
    ).rejects.toThrow(/conversation_id/)
  })
})
