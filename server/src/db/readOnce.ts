// One screen's figures lean on the same facts (the accounts, the bills, the
// categories), so answering one request asks the database the same questions
// many times over. While a read runs, each question is asked once and its
// answer shared. Never a second source of truth: the answers last only as
// long as the request, and any write in it forgets them all.

import { AsyncLocalStorage } from 'node:async_hooks'
import type pg from 'pg'

interface Reads {
  /** Each answer, given or still on its way, by its question and values. */
  answers: Map<string, Promise<pg.QueryResult>>
  /** False once the request is answered, so work it left running reads afresh. */
  open: boolean
}

/** The reads of the request being answered; follows its awaits, and no other request's. */
const current = new AsyncLocalStorage<Reads>()

/** Runs a request that only reads, asking the database each question once. */
export async function readingOnce<T>(work: () => Promise<T>): Promise<T> {
  const reads: Reads = { answers: new Map(), open: true }
  try {
    return await current.run(reads, work)
  } finally {
    reads.open = false
  }
}

/** Forgets what this request has read; called after every write, as any answer may have changed. */
export function forgetReads(): void {
  current.getStore()?.answers.clear()
}

/** A statement that only reads. A WITH may hold a write, so it counts only with none in it. */
function onlyReads(sql: string): boolean {
  return /^\s*(select|with)\b/i.test(sql) && !/\b(insert|update|delete)\b/i.test(sql)
}

/** The answer with rows of its own, so a caller that changes one changes only its copy. */
function copyOf(result: pg.QueryResult): pg.QueryResult {
  return { ...result, rows: result.rows.map((row: object) => ({ ...row })) }
}

type Ask = (sql: string, values?: unknown[]) => Promise<pg.QueryResult>

/** Makes a pool share answers within a request, wherever `readingOnce` runs one. */
export function shareReads(pool: pg.Pool): pg.Pool {
  const ask = pool.query.bind(pool) as Ask

  const askOnce: Ask = async (sql, values) => {
    if (!onlyReads(sql)) return ask(sql, values).finally(forgetReads)
    const reads = current.getStore()
    if (!reads?.open) return ask(sql, values)
    const question = JSON.stringify([sql, values])
    let answer = reads.answers.get(question)
    if (!answer) {
      answer = ask(sql, values)
      reads.answers.set(question, answer)
    }
    return copyOf(await answer)
  }

  // pg describes many ways to call query; Leeway uses this one alone.
  pool.query = askOnce as typeof pool.query
  return pool
}
