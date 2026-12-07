// Whether the owner is typing: a field that takes typed text has focus, so a
// phone's keyboard is up. The shell (Shell.tsx) marks itself while it is, and
// on a touch screen the tab bar and Ask Leeway's button step out of the
// keyboard's way (styles/shell.css) instead of floating over the page.

import { useEffect, useState } from 'react'

/** Input types that open a picker or nothing at all, never the keyboard. */
const NO_KEYBOARD = new Set([
  'button',
  'checkbox',
  'color',
  'date',
  'datetime-local',
  'file',
  'hidden',
  'image',
  'month',
  'radio',
  'range',
  'reset',
  'submit',
  'time',
  'week',
])

/** Whether focus on this element brings up a phone's keyboard. */
export function isTextField(target: EventTarget | null): boolean {
  if (target instanceof HTMLTextAreaElement) return !target.readOnly
  if (target instanceof HTMLInputElement) return !target.readOnly && !NO_KEYBOARD.has(target.type)
  return false
}

/**
 * How long, in milliseconds, what stepped aside waits to come back once focus
 * leaves a field: about as long as a phone's keyboard takes to close. Coming
 * back at once, the tab bar could land under a finger partway through a tap
 * on a button where it sits, and take the tap.
 */
export const LEAVE_DELAY_MS = 300

/** Whether a text field has focus now, kept up to date as focus moves. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement))
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined
    const check = () => {
      clearTimeout(timer)
      setTyping(isTextField(document.activeElement))
    }
    // Into a field: typing at once, even when straight from another field.
    const enter = (event: FocusEvent) => {
      if (isTextField(event.target)) check()
    }
    // Out of anything: checked again once the keyboard would have closed.
    const leave = () => {
      clearTimeout(timer)
      timer = setTimeout(check, LEAVE_DELAY_MS)
    }
    // A field removed while focused fires no focus event, but its keyboard
    // closing resizes the visible screen, so that is checked too.
    const viewport = window.visualViewport
    document.addEventListener('focusin', enter)
    document.addEventListener('focusout', leave)
    viewport?.addEventListener('resize', check)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('focusin', enter)
      document.removeEventListener('focusout', leave)
      viewport?.removeEventListener('resize', check)
    }
  }, [])
  return typing
}
