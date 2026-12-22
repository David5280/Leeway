// Chat's fakes, shared by its tests: the conversation the server keeps, a
// stream fed an event at a time, and the page drawn signed in.

import { Route, Routes } from 'react-router-dom'
import type { ChatEvent } from '../api/chat'
import type { Output } from '../api/client'
import { ChatPage } from '../pages/Chat'
import { fakeServer, renderSignedIn, type Handlers } from './fake'

export type ChatView = Output<'get_chat'>
export type Conversation = NonNullable<ChatView['conversation']>
export type Message = ChatView['messages'][number]

export const AT = '2026-11-20T18:00:00.000Z'
export const message = (id: string, role: Message['role'], text: string): Message => ({
  id,
  role,
  text,
  createdAt: AT,
})

/** A conversation in the list, last used just now unless told otherwise. */
export const conversation = (
  id: string,
  title: string,
  fields: Partial<Conversation> = {},
): Conversation => {
  const now = new Date().toISOString()
  return { id, title, pinned: false, createdAt: now, activeAt: now, ...fields }
}

/** The conversation chatView's messages are in, when it has any. */
export const GOING_ON = conversation('1f0c3a5e-6b7d-4e8f-9a0b-2c4d6e8f0a1b', 'Money check')

export function chatView(fields: Partial<ChatView> = {}): ChatView {
  return {
    available: true,
    answering: false,
    conversation: fields.messages?.length ? GOING_ON : null,
    messages: [],
    changes: [],
    facts: [],
    allowance: { usedTokens: 0, limitTokens: 600_000, resetsOn: '2026-11-21' },
    ...fields,
  }
}

/** What the fake server keeps between requests. */
export interface Kept {
  view: ChatView
}

/** Handlers for Chat's actions, keeping the conversation and facts as the server would. */
export function chatHandlers(
  initial: ChatView = chatView(),
  available = true,
  kept?: Kept,
): Handlers {
  const state = kept ?? { view: initial }
  return {
    get_chat_status: () => ({ available }),
    get_chat: () => state.view,
    list_chat_conversations: () => ({ conversations: [] }),
    forget_fact: ({ id }) => {
      state.view = { ...state.view, facts: state.view.facts.filter((fact) => fact.id !== id) }
      return { forgotten: id }
    },
  }
}

export const sse = (event: ChatEvent) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`

/** A stream the test feeds an event at a time. */
export function liveStream() {
  let push: (text: string) => void = () => {}
  let end: () => void = () => {}
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const encoder = new TextEncoder()
      push = (text) => controller.enqueue(encoder.encode(text))
      end = () => controller.close()
    },
  })
  return {
    response: () => new Response(body, { headers: { 'Content-Type': 'text/event-stream' } }),
    send: (event: ChatEvent) => push(sse(event)),
    end: () => end(),
  }
}

export function renderChat(handlers: Handlers, routes: Record<string, () => Response> = {}) {
  const server = fakeServer(handlers, routes)
  renderSignedIn(
    <Routes>
      <Route path="/chat" element={<ChatPage />} />
      <Route path="/" element={<p>Overview page</p>} />
    </Routes>,
    { route: '/chat' },
  )
  return server
}
