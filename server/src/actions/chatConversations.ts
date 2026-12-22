// Actions for Chat's conversations: listing and searching them, renaming,
// pinning and deleting one. A conversation is started by its first question
// (http/chat.ts), so it never sits empty.
//
// App-only, like the rest of Chat (chat.ts).

import { z } from 'zod'
import {
  deleteConversation,
  listConversations,
  updateConversation,
} from '../domain/chat/conversations.js'
import { CONVERSATION_TITLE_MAX } from '../domain/chat/limits.js'
import { defineAction } from './action.js'

export const listChatConversationsAction = defineAction({
  name: 'list_chat_conversations',
  title: 'Conversations',
  description:
    'Every conversation in Chat, pinned ones first, then the most recently used. With search, only those with that text in their name or in anything said.',
  input: z.object({ search: z.string().max(200).optional() }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { search }) => ({ conversations: await listConversations(ctx.db, search) }),
})

export const updateChatConversationAction = defineAction({
  name: 'update_chat_conversation',
  title: 'Rename or pin a conversation',
  description: `Renames a conversation in Chat (at most ${CONVERSATION_TITLE_MAX} characters), or pins or unpins it. Pinned conversations are listed first.`,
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
  run: (ctx, { id, ...change }) => updateConversation(ctx.db, id, change),
})

export const deleteChatConversationAction = defineAction({
  name: 'delete_chat_conversation',
  title: 'Delete a conversation',
  description:
    'Deletes a conversation in Chat with everything said in it. An answer still on its way to it is not kept. What Leeway was told to remember stays.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    await deleteConversation(ctx.db, id)
    return { deleted: id }
  },
})

/** The conversation actions, in the order the action list keeps them. */
export const chatConversationActions = [
  listChatConversationsAction,
  updateChatConversationAction,
  deleteChatConversationAction,
]
