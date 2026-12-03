// Whether the owner is typing (useTyping.ts): which fields bring up a phone's
// keyboard, and the answer kept up to date as focus moves and the keyboard closes.

import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { isTextField, LEAVE_DELAY_MS, useTyping } from './useTyping'

afterEach(() => vi.unstubAllGlobals())

/** A field of the given input type, made to ask about. */
function input(type: string, readOnly = false): HTMLInputElement {
  const field = document.createElement('input')
  field.type = type
  field.readOnly = readOnly
  return field
}

describe('which fields bring up the keyboard', () => {
  it('counts fields that take typed text', () => {
    for (const type of ['text', 'search', 'email', 'number', 'tel', 'url', 'password']) {
      expect(isTextField(input(type))).toBe(true)
    }
    expect(isTextField(document.createElement('textarea'))).toBe(true)
  })

  it('leaves out pickers, buttons, read-only fields and everything else', () => {
    for (const type of ['checkbox', 'radio', 'range', 'date', 'time', 'submit', 'file']) {
      expect(isTextField(input(type))).toBe(false)
    }
    expect(isTextField(input('text', true))).toBe(false)
    const notes = document.createElement('textarea')
    notes.readOnly = true
    expect(isTextField(notes)).toBe(false)
    expect(isTextField(document.createElement('select'))).toBe(false)
    expect(isTextField(document.createElement('button'))).toBe(false)
    expect(isTextField(null)).toBe(false)
  })
})

/** Shows whether the owner is typing, beside two text fields and a checkbox. */
function Typing() {
  return (
    <>
      <output aria-label="Typing">{String(useTyping())}</output>
      <input aria-label="Note" />
      <input aria-label="Memo" />
      <input aria-label="Done" type="checkbox" />
    </>
  )
}

const typing = () => screen.getByLabelText('Typing').textContent
const focus = (label: string) => act(() => screen.getByLabelText(label).focus())
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms))

describe('while focus moves', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('answers true on a text field at once', () => {
    render(<Typing />)
    expect(typing()).toBe('false')
    focus('Note')
    expect(typing()).toBe('true')
  })

  it('answers false only once the keyboard would have closed, so a tap is never taken', () => {
    render(<Typing />)
    focus('Note')
    focus('Done')
    wait(LEAVE_DELAY_MS - 1)
    expect(typing()).toBe('true')
    wait(1)
    expect(typing()).toBe('false')
  })

  it('stays true as focus moves straight from one text field to another', () => {
    render(<Typing />)
    focus('Note')
    focus('Memo')
    wait(LEAVE_DELAY_MS)
    expect(typing()).toBe('true')
  })

  it('starts true when a text field already has focus', () => {
    const field = document.body.appendChild(input('text'))
    field.focus()
    render(<Typing />)
    expect(typing()).toBe('true')
    field.remove()
  })

  it('checks again when the keyboard closes and the visible screen resizes', () => {
    const viewport = new EventTarget()
    vi.stubGlobal('visualViewport', viewport)
    const { unmount } = render(<Typing />)
    const field = document.body.appendChild(input('text'))
    act(() => field.focus())
    expect(typing()).toBe('true')
    // Removed while focused: no focus event, but the keyboard closes.
    field.remove()
    act(() => {
      viewport.dispatchEvent(new Event('resize'))
    })
    expect(typing()).toBe('false')
    const stop = vi.spyOn(viewport, 'removeEventListener')
    unmount()
    expect(stop).toHaveBeenCalledWith('resize', expect.any(Function))
  })

  it('lets go of a pending check when it goes away', () => {
    const { unmount } = render(<Typing />)
    focus('Note')
    const start = vi.spyOn(globalThis, 'setTimeout')
    focus('Done')
    const pending = start.mock.results.at(-1)!.value
    const stop = vi.spyOn(globalThis, 'clearTimeout')
    unmount()
    expect(stop).toHaveBeenCalledWith(pending)
  })
})
