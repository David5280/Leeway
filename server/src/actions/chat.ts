// Actions for Chat: whether it is on, a conversation and what Leeway was
// told to remember, clearing the quick questions, forgetting a fact, and
// making or turning down a change Chat offered. Topics have their own
// (chatTopics.ts); the questions themselves stream over their own route
// (http/chat.ts).
//
// All are app-only: Chat sends the owner's words to Anthropic, and what it
// keeps is theirs to see and delete, never an assistant's.

import { z } from 'zod'
import { changeAction } from '../chat/changes.js'
import { listChanges, reopenChange, settleChange } from '../domain/chat/changeStore.js'
import { chatAllowance } from '../domain/chat/allowance.js'
import { isAnswering } from '../domain/chat/answering.js'
import { clearMessages, deleteFact, listFacts, listMessages } from '../domain/chat/store.js'
import { getTopic, listTopics } from '../domain/chat/topics.js'
import { getSettings } from '../domain/settings.js'
import { defineAction, runAction } from './action.js'
import { chatTopicActions } from './chatTopics.js'

export const getChatStatusAction = defineAction({
  name: 'get_chat_status',
  title: 'Is Chat on?',
  description:
    'Whether Chat is available: only when the server has an Anthropic key. Without one, the app shows no Chat at all.',
  input: z.object({}),
  scope: 'read',
  surface: 'app',
  run: async (ctx) => ({ available: ctx.ai !== null }),
})

export const getChatAction = defineAction({
  name: 'get_chat',
  title: 'Chat',
  description:
    "One conversation in Chat, oldest first: a topic's, or the quick questions' when no topic is given. With it, every topic (pinned first, then the most recently used), the changes answers offered, what the owner told Leeway to remember, today's use of Chat's daily allowance in tokens, and whether a question is being answered now (its answer joins its conversation once done).",
  input: z.object({ topicId: z.uuid().optional() }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { topicId }) => {
    // A topic deleted elsewhere is not found, rather than shown empty.
    if (topicId) await getTopic(ctx.db, topicId)
    const settings = await getSettings(ctx.db)
    const [messages, topics, changes, facts, allowance] = await Promise.all([
      listMessages(ctx.db, topicId ?? null),
      listTopics(ctx.db),
      listChanges(ctx.db),
      listFacts(ctx.db),
      chatAllowance(ctx.db, settings, ctx.now()),
    ])
    return {
      available: ctx.ai !== null,
      answering: isAnswering(ctx.db),
      messages,
      topics,
      changes,
      facts,
      allowance,
    }
  },
})

export const clearChatAction = defineAction({
  name: 'clear_chat',
  title: 'Clear quick questions',
  description:
    'Deletes the quick questions in Chat, the ones asked outside any topic. An answer still on its way is not added back. Topics, and what Leeway was told to remember, stay.',
  input: z.object({}),
  scope: 'write',
  surface: 'app',
  run: async (ctx) => {
    await clearMessages(ctx.db)
    return { cleared: true }
  },
})

export const forgetFactAction = defineAction({
  name: 'forget_fact',
  title: 'Forget something',
  description: 'Deletes one thing Leeway was told to remember in Chat.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    await deleteFact(ctx.db, id)
    return { forgotten: id }
  },
})

export const makeChatChangeAction = defineAction({
  name: 'make_chat_change',
  title: 'Make a change Chat offered',
  description:
    'Makes one change Chat offered under an answer, exactly as it was shown. A change already made or turned down is refused, so it never runs twice; one that fails is offered again.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    const change = await settleChange(ctx.db, id, 'made', ctx.now())
    try {
      // Run as the owner, through the action's own checks, as if they made it themselves.
      await runAction(ctx, changeAction(change.action)!, change.input)
    } catch (error) {
      await reopenChange(ctx.db, id)
      throw error
    }
    return { made: id }
  },
})

export const declineChatChangeAction = defineAction({
  name: 'decline_chat_change',
  title: 'Turn down a change Chat offered',
  description: 'Leaves a change Chat offered unmade, and stops offering it.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    await settleChange(ctx.db, id, 'declined', ctx.now())
    return { declined: id }
  },
})

/** Chat's actions, in the order the action list keeps them. */
export const chatActions = [
  getChatStatusAction,
  getChatAction,
  clearChatAction,
  makeChatChangeAction,
  declineChatChangeAction,
  forgetFactAction,
  ...chatTopicActions,
]
