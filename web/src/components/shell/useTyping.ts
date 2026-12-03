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

/** Whether a text field has focus now, kept up to date as focus moves. */
export function useTyping(): boolean {
  const [typing, setTyping] = useState(() => isTextField(document.activeElement))
  useEffect(() => {
    const check = () => setTyping(isTextField(document.activeElement))
    // While focus leaves, the field it moves to (if any) is the related target.
    const leave = (event: FocusEvent) => setTyping(isTextField(event.relatedTarget))
    // A field removed while focused fires no focus event, but its keyboard
    // closing resizes the visible screen, so that is checked too.
    const viewport = window.visualViewport
    document.addEventListener('focusin', check)
    document.addEventListener('focusout', leave)
    viewport?.addEventListener('resize', check)
    return () => {
      document.removeEventListener('focusin', check)
      document.removeEventListener('focusout', leave)
      viewport?.removeEventListener('resize', check)
    }
  }, [])
  return typing
}
