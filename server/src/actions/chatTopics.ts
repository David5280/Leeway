// Actions for Chat's topics: renaming, pinning and deleting one, and turning
// a quick question into a topic to keep talking about it. A topic is started
// by its first question (http/chat.ts), so it never sits empty.
//
// App-only, like the rest of Chat (chat.ts).

import { z } from 'zod'
import { TOPIC_TITLE_MAX } from '../domain/chat/limits.js'
import { deleteTopic, followUp, updateTopic } from '../domain/chat/topics.js'
import { defineAction } from './action.js'

export const updateChatTopicAction = defineAction({
  name: 'update_chat_topic',
  title: 'Rename or pin a topic',
  description: `Renames a topic in Chat (at most ${TOPIC_TITLE_MAX} characters), or pins or unpins it. Pinned topics are listed first.`,
  input: z
    .object({
      id: z.uuid(),
      title: z.string().optional(),
      pinned: z.boolean().optional(),
    })
    .refine((change) => change.title !== undefined || change.pinned !== undefined, {
      message: 'Give a new name, or say whether to pin it.',
    }),
  scope: 'write',
  surface: 'app',
  run: (ctx, { id, ...change }) => updateTopic(ctx.db, id, change),
})

export const deleteChatTopicAction = defineAction({
  name: 'delete_chat_topic',
  title: 'Delete a topic',
  description:
    'Deletes a topic in Chat with its conversation. An answer still on its way to it is not kept. What Leeway was told to remember stays.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    await deleteTopic(ctx.db, id)
    return { deleted: id }
  },
})

export const followUpChatAction = defineAction({
  name: 'follow_up_chat',
  title: 'Keep talking about an answer',
  description:
    'Moves a quick question and its answer into a new topic titled after the question, so the next question there is answered with them in mind.',
  input: z.object({ answerId: z.string().regex(/^\d{1,18}$/) }),
  scope: 'write',
  surface: 'app',
  run: (ctx, { answerId }) => followUp(ctx.db, answerId, ctx.now()),
})

/** The topic actions, in the order the action list keeps them. */
export const chatTopicActions = [updateChatTopicAction, deleteChatTopicAction, followUpChatAction]
