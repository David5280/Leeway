// The owner's name, as their bank and payment apps write it, so a Zelle or
// Venmo to or from themselves counts as moving their own money. Other ways an
// app wrote it, learned from "This was me" on a payment, are listed to remove.

import { useState, type FormEvent } from 'react'
import { useApp } from '../../lib/app'
import { withoutName, withYourName } from '../../lib/yourNames'
import { Section, useSave } from './Section'

export function YourNameSection() {
  const { settings } = useApp()
  const names = settings.yourNames
  const save = useSave()
  const [text, setText] = useState(names[0] ?? '')

  // Follows a name saved elsewhere ("This was me", setup or an assistant),
  // adjusted while rendering rather than in an effect.
  const [shown, setShown] = useState(names[0])
  if (shown !== names[0]) {
    setShown(names[0])
    setText(names[0] ?? '')
  }

  function submit(event: FormEvent) {
    event.preventDefault()
    save.settings({ yourNames: withYourName(names, text) })
  }

  return (
    <Section
      id="your-name"
      title="Your name"
      hint="As your bank and payment apps write it. A Zelle or Venmo to or from you then counts as moving your own money, never as income or spending."
    >
      <form className="row wrap" onSubmit={submit} aria-label="Your name">
        <input
          className="input"
          autoComplete="name"
          maxLength={80}
          placeholder="Your full name"
          aria-label="Your full name"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn primary">
          Save
        </button>
      </form>
      {names.length > 1 && (
        <ul className="stack-sm" aria-label="Other ways apps write your name">
          {names.slice(1).map((name, i) => (
            <li key={name} className="row-between">
              <span>{name}</span>
              <button
                type="button"
                className="btn ghost small"
                aria-label={`Remove ${name}`}
                onClick={() => save.settings({ yourNames: withoutName(names, i + 1) })}
              >
                Remove
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
