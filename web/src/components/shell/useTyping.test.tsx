// Whether the owner is typing (useTyping.ts): which fields bring up a phone's
// keyboard, and the answer kept up to date as focus moves and the keyboard closes.

import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { isTextField, useTyping } from './useTyping'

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

/** Shows whether the owner is typing, beside a text field and a checkbox. */
function Typing() {
  return (
    <>
      <output aria-label="Typing">{String(useTyping())}</output>
      <input aria-label="Note" />
      <input aria-label="Done" type="checkbox" />
    </>
  )
}

const typing = () => screen.getByLabelText('Typing').textContent

describe('while focus moves', () => {
  it('answers true on a text field, and false once focus leaves it', () => {
    render(<Typing />)
    expect(typing()).toBe('false')
    act(() => screen.getByLabelText('Note').focus())
    expect(typing()).toBe('true')
    act(() => screen.getByLabelText('Done').focus())
    expect(typing()).toBe('false')
  })

  it('stays true as focus moves straight from one text field to another', () => {
    render(<Typing />)
    fireEvent.focusOut(screen.getByLabelText('Note'), {
      relatedTarget: screen.getByLabelText('Note'),
    })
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
})
