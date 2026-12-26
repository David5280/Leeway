// The picture under the newest answer: the first screen it links to that has
// one, only in the new look and only for an answer given today, and gone
// while the next question is answered.

import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Route, Routes } from 'react-router-dom'
import type { Settings } from '../../api/client'
import { ChatPage } from '../Chat'
import { HORIZON } from '../../lib/look'
import { chatHandlers, chatView, liveStream, message } from '../../test/chat'
import { fakeServer, renderSignedIn, settings, settingsWith } from '../../test/fake'
import { playbookOf, SPLIT } from '../../test/playbook'

const TODAY = new Date('2026-11-20T18:00:00Z')
const NEW_LOOK = settingsWith({ appearance: { ...settings.appearance, ...HORIZON } })
const ANSWER = 'Yes. See [Inbox](/inbox), then [Your plan](/plan) and [Spending](/spending).'

const scrolledTo = vi.fn<(this: Element) => void>()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: TODAY })
  Element.prototype.scrollIntoView = function () {
    scrolledTo.call(this)
  }
})
afterEach(() => {
  delete (Element.prototype as Partial<Element>).scrollIntoView
  vi.useRealTimers()
  vi.unstubAllGlobals()
  scrolledTo.mockClear()
})

async function openChat({
  answer = ANSWER,
  look = NEW_LOOK,
  routes = {},
}: { answer?: string; look?: Settings; routes?: Record<string, () => Response> } = {}) {
  const view = chatView({
    messages: [message('1', 'user', 'Can I buy it?'), message('2', 'assistant', answer)],
  })
  const server = fakeServer(
    { ...chatHandlers(view), get_payday_playbook: () => playbookOf({ split: SPLIT }) },
    routes,
  )
  renderSignedIn(
    <Routes>
      <Route path="/chat" element={<ChatPage />} />
    </Routes>,
    { route: '/chat', settings: look },
  )
  await screen.findByText(/^Yes\./)
  return server
}

const log = () => within(screen.getByRole('list', { name: 'Conversation' }))
const picture = () => log().findByRole('region', { name: 'Every dollar’s job' })
const noPicture = () => expect(document.querySelector('.hz-answer')).toBeNull()

describe('the picture under the newest answer', () => {
  it('is of the first screen it links to that has one', async () => {
    const server = await openChat()
    expect(await picture()).toBeVisible()
    expect(server.actions('get_spending_lately')).toHaveLength(0)
  })

  it('leaves the words it is about in view above it', async () => {
    await openChat()
    await picture()
    const end = document.querySelector('.chat-words-end')!
    expect(scrolledTo.mock.contexts.at(-1)).toBe(end)
    expect(end.compareDocumentPosition(await picture())).toBe(Node.DOCUMENT_POSITION_FOLLOWING)
  })

  it('makes way for the next question', async () => {
    const stream = liveStream()
    await openChat({ routes: { '/api/chat': stream.response } })
    await picture()
    await userEvent.type(screen.getByRole('textbox', { name: 'Your question' }), 'And now?{Enter}')
    await waitFor(noPicture)
    stream.end()
  })

  it('is left out when no screen it links to has one', async () => {
    await openChat({ answer: 'Yes. It is in your [Inbox](/inbox).' })
    noPicture()
  })

  it('is left out of an answer from another day, whose figures were that day’s', async () => {
    vi.setSystemTime(new Date('2026-11-21T18:00:00Z'))
    await openChat()
    noPicture()
  })

  it('belongs to the new look alone', async () => {
    await openChat({ look: settings })
    noPicture()
  })
})
