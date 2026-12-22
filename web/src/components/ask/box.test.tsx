// The conversation in Ask Leeway's box outlasts the box: an answer keeps
// streaming while it is closed, and it opens on another tab with the same
// conversation, scrolled where it was left, without reading it again. Each
// question carries the screen it was asked from, and "/" opens the box.

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CONVERSATION_BREAK_MS } from '../../../../server/src/domain/chat/limits'
import { answerStream, message, renderAsk } from '../../test/ask'
import { GOING_ON } from '../../test/chat'
import { COMPUTER } from '../../test/frames'

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

const button = () => screen.findByRole('button', { name: 'Ask Leeway' })
const box = () => screen.findByRole('dialog', { name: 'Ask Leeway' })
const field = async () => within(await box()).findByRole('textbox', { name: 'Your question' })
const closed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())

describe('an answer on its way', () => {
  it('keeps streaming while the box is closed, and shows when it opens again', async () => {
    const user = userEvent.setup()
    const stream = answerStream()
    const { asked } = renderAsk('/plan', { answer: () => stream.response })
    await user.click(await button())
    await user.type(await field(), 'Why so low?{Enter}')
    await waitFor(() => expect(asked).toHaveLength(1))
    stream.text('Rent came out ')
    expect(await within(await box()).findByText(/Rent came out/)).toBeVisible()

    await user.keyboard('{Escape}')
    await closed()
    // More arrives, and the answer finishes, with no box on screen.
    stream.text('on the 1st.')
    stream.done('Why so low?', 'Rent came out on the 1st.')

    await user.click(await button())
    expect(await within(await box()).findByText('Rent came out on the 1st.')).toBeVisible()
    expect(asked).toHaveLength(1)
  })

  it('shows the part streamed so far when opened again mid-answer', async () => {
    const user = userEvent.setup()
    const stream = answerStream()
    renderAsk('/plan', { answer: () => stream.response })
    await user.click(await button())
    await user.type(await field(), 'Am I on track?{Enter}')
    stream.text('Mostly, ')
    await within(await box()).findByText(/Mostly/)
    await user.click(within(await box()).getByRole('button', { name: 'Close Ask Leeway' }))
    await closed()
    stream.text('yes.')

    await user.click(await button())
    expect(await within(await box()).findByText(/Mostly, yes\./)).toBeVisible()
  })
})

describe('moving between tabs', () => {
  it('keeps the conversation and its scroll, without reading it again', async () => {
    const user = userEvent.setup()
    const { server } = renderAsk('/plan', {
      size: COMPUTER,
      shellPerPage: true,
      messages: [message('m1', 'user', 'How am I doing?'), message('m2', 'assistant', 'Fine.')],
    })
    await user.click(await button())
    await within(await box()).findByText('How am I doing?')
    const before = document.querySelector<HTMLElement>('.chat-scroll')!
    before.scrollTop = 120
    fireEvent.scroll(before)

    // A tab pressed outside the box closes it and goes; the new tab draws its own frame.
    await user.click(screen.getByRole('link', { name: 'Wealth' }))
    await closed()
    await user.click(await button())
    const opened = await box()
    expect(within(opened).getByText('How am I doing?')).toBeVisible()
    const after = document.querySelector<HTMLElement>('.chat-scroll')!
    expect(after).not.toBe(before)
    expect(after.scrollTop).toBe(120)
    expect(await field()).toHaveAttribute('placeholder', 'Ask about Net worth')
    expect(server.actions('get_chat')).toHaveLength(1)
  })
})

describe('opening it after a long break', () => {
  it('asks again which conversation is going on, instead of the one left open', async () => {
    const user = userEvent.setup()
    const messages = [message('m1', 'user', 'How am I doing?'), message('m2', 'assistant', 'Fine.')]
    renderAsk('/plan', { messages })
    await user.click(await button())
    await within(await box()).findByText('How am I doing?')
    await user.keyboard('{Escape}')
    await closed()

    // Nothing is going on by the time it opens again.
    messages.length = 0
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + CONVERSATION_BREAK_MS)
    await user.click(await button())
    expect(await within(await box()).findByRole('button', { name: /PS5 Pro/ })).toBeVisible()
    expect(within(await box()).queryByText('How am I doing?')).not.toBeInTheDocument()
  })
})

describe('the list of past conversations', () => {
  it('opens in the box, and Escape in a new name leaves the box open', async () => {
    const user = userEvent.setup()
    renderAsk('/plan', { conversations: [GOING_ON] })
    await user.click(await button())
    await field()
    await user.click(within(await box()).getByRole('button', { name: 'Past conversations' }))
    await user.click(await screen.findByRole('button', { name: `More for ${GOING_ON.title}` }))
    await user.keyboard('{Escape}')
    await user.click(screen.getByRole('button', { name: `More for ${GOING_ON.title}` }))
    await user.click(screen.getByRole('menuitem', { name: 'Rename' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('textbox', { name: 'Conversation name' })).not.toBeInTheDocument()
    expect(await box()).toBeVisible()

    // The "/" key means typing a question, so it leaves the list.
    fireEvent.keyDown(document.body, { key: '/' })
    const input = await field()
    await waitFor(() => expect(input).toHaveFocus())
  })
})

describe('the screen sent with each question', () => {
  it('names the screen it was asked on', async () => {
    const user = userEvent.setup()
    const { asked } = renderAsk('/plan')
    await user.click(await button())
    await user.type(await field(), 'Why so low?{Enter}')
    await waitFor(() => expect(asked).toHaveLength(1))
    expect(asked[0]).toEqual({ message: 'Why so low?', context: { screen: 'Your plan' } })
  })

  it('names none from the full Chat page', async () => {
    const user = userEvent.setup()
    const { asked } = renderAsk('/chat')
    await user.type(await screen.findByRole('textbox', { name: 'Your question' }), 'Hi{Enter}')
    await waitFor(() => expect(asked).toEqual([{ message: 'Hi' }]))
  })
})

describe('the "/" key', () => {
  it.each([
    ['a phone', undefined],
    ['a computer', COMPUTER],
  ])('opens the box on %s with its field ready to type in', async (_, size) => {
    renderAsk('/plan', { size })
    await button()
    fireEvent.keyDown(document.body, { key: '/' })
    const input = await field()
    await waitFor(() => expect(input).toHaveFocus())
  })

  it('focuses the full page field on Chat, with no box', async () => {
    renderAsk('/chat', { size: COMPUTER })
    const input = await screen.findByRole('textbox', { name: 'Your question' })
    fireEvent.keyDown(document.body, { key: '/' })
    await waitFor(() => expect(input).toHaveFocus())
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('types a slash in a field instead, and leaves a slash with a modifier alone', async () => {
    const user = userEvent.setup()
    renderAsk('/plan')
    await button()
    const note = screen.getByRole('textbox', { name: 'Note' })
    await user.type(note, 'a/b')
    expect(note).toHaveValue('a/b')
    fireEvent.keyDown(document.body, { key: '/', ctrlKey: true })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

describe('closing from the page beside it', () => {
  it('closes on Escape even after focus has left the box', async () => {
    const user = userEvent.setup()
    renderAsk('/plan')
    await user.click(await button())
    await field()
    // Focus moves to the page while the box stays open (it holds no focus trap).
    ;(document.activeElement as HTMLElement | null)?.blur()
    expect(await box()).toBeInTheDocument()
    await user.keyboard('{Escape}')
    await closed()
  })
})
