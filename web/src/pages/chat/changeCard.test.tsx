// A change Leeway offered: shown under the answer it came with, made or left
// with a tap, settled once, and a refusal shown where it was asked.

import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Route, Routes } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Output } from '../../api/client'
import { chatView, message } from '../../test/ask'
import { failing, fakeServer, renderSignedIn, type Handlers } from '../../test/fake'
import { ChatPage } from '../Chat'

afterEach(() => vi.unstubAllGlobals())

type Change = Output<'get_chat'>['changes'][number]

const ID = '5d0c3a8e-1b2f-4c6d-9e7a-0f1b2c3d4e5f'

const OFFER: Change = {
  id: ID,
  messageId: '2',
  title: 'Change a budget',
  lines: [
    { label: 'Category', value: 'Dining' },
    { label: 'Budget', value: '$400' },
  ],
  status: 'offered',
}

/** A question, the answer that offered the change, and a later exchange. */
const MESSAGES = [
  message('1', 'user', 'Raise dining to 400'),
  message('2', 'assistant', 'I can set Dining to $400 a month.'),
  message('3', 'user', 'Thanks'),
  message('4', 'assistant', 'Any time.'),
]

/** Chat's handlers, keeping the change's status as the server would. */
function handlers(change: Change): Handlers {
  let current = change
  const settle = (status: Change['status']) => {
    current = { ...current, status }
    return status === 'made' ? { made: ID } : { declined: ID }
  }
  return {
    get_chat_status: () => ({ available: true }),
    get_chat: () => ({ ...chatView(MESSAGES), changes: [current] }),
    make_chat_change: () => settle('made'),
    decline_chat_change: () => settle('declined'),
  }
}

function renderChat(change: Change = OFFER, routes: Record<string, () => Response> = {}) {
  const server = fakeServer(handlers(change), routes)
  renderSignedIn(
    <Routes>
      <Route path="/chat" element={<ChatPage />} />
    </Routes>,
    { route: '/chat' },
  )
  return server
}

describe('A change Leeway offers', () => {
  it('shows what it changes under the answer that offered it', async () => {
    renderChat()
    const card = await screen.findByRole('region', { name: 'Change a budget' })
    const answer = screen.getByText('I can set Dining to $400 a month.').closest('li')
    expect(answer).toContainElement(card)
    expect(within(card).getByText('Category')).toBeVisible()
    expect(within(card).getByText('Dining')).toBeVisible()
    expect(within(card).getByText('$400')).toBeVisible()
    // The later answer offered nothing, so it has no card.
    expect(screen.getByText('Any time.').closest('li')).not.toContainElement(card)
  })

  it('makes the change with a tap, then says it is done', async () => {
    const server = renderChat()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Make this change' }))
    expect(await screen.findByText('Done')).toBeVisible()
    expect(server.actions('make_chat_change')).toEqual([{ id: ID }])
    expect(screen.queryByRole('button', { name: 'Not now' })).not.toBeInTheDocument()
  })

  it('leaves things as they were when turned down', async () => {
    const server = renderChat()
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Not now' }))
    expect(await screen.findByText('Left as it was')).toBeVisible()
    expect(server.actions('decline_chat_change')).toEqual([{ id: ID }])
    expect(server.actions('make_chat_change')).toHaveLength(0)
  })

  it('shows a settled change without its buttons', async () => {
    renderChat({ ...OFFER, status: 'made' })
    const card = await screen.findByRole('region', { name: 'Change a budget' })
    expect(within(card).getByText('Done')).toBeVisible()
    expect(within(card).queryByRole('button')).not.toBeInTheDocument()
  })

  it('says why when the change cannot be made, and keeps the offer', async () => {
    renderChat(OFFER, {
      '/api/actions/make_chat_change': failing('This change was already made or turned down.', 409),
    })
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Make this change' }))
    expect(await screen.findByText('This change was already made or turned down.')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Make this change' })).toBeEnabled()
  })
})
