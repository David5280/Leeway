// Conversations for tests of Chat: keeping a question with its answer as Chat
// does, and reading every word kept, whichever conversation it is in.

import type { AppContext } from '../../src/context.js'
import { saveExchange, type Exchange } from '../../src/domain/chat/store.js'

/** Keeps a question, answered "<question> Yes.", in a conversation or in one it starts. */
export async function keepQuestion(
  ctx: AppContext,
  question: string,
  { at = ctx.now(), conversationId = null }: { at?: Date; conversationId?: string | null } = {},
): Promise<Exchange> {
  const answer = `${question} Yes.`
  const kept = await saveExchange(ctx.db, { question, answer, at, conversationId })
  if (!kept) throw new Error('Its conversation is gone')
  return kept
}

/** Every message kept, as [role, text], oldest first. */
export async function everythingSaid(ctx: AppContext): Promise<[string, string][]> {
  const { rows } = await ctx.db.query<{ role: string; text: string }>(
    'SELECT role, text FROM chat_messages ORDER BY id',
  )
  return rows.map(({ role, text }) => [role, text])
}
