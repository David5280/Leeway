// A card's name with a quiet pencil beside it that renames the card in place.
// It saves the same name Settings, Accounts edits (update_account's
// displayName), so the new name shows on every screen at once. Enter or leaving
// the field saves, Escape keeps the name as it was, and an emptied field gives
// the bank's own name back.

import { useRef, useState, type FormEvent } from 'react'
import { useActionMutation } from '../../../api/hooks'
import { ErrorNote, Icon } from '../../../components/ui'

type Named = { id: string; name: string }

/** The field that replaces the name while it is renamed. */
function NameField({ id, name, onDone }: Named & { onDone: () => void }) {
  const update = useActionMutation('update_account')
  const [draft, setDraft] = useState(name)
  // Escape closes the field, and closing it must not save what it held.
  const cancelled = useRef(false)

  const save = () => {
    if (cancelled.current || update.isPending) return
    const next = draft.trim()
    if (next === name) return onDone()
    update.mutate({ id, displayName: next || null }, { onSuccess: onDone })
  }
  const submit = (event: FormEvent) => {
    event.preventDefault()
    save()
  }

  return (
    <form className="card-name" onSubmit={submit} aria-label={`Rename ${name}`}>
      <input
        className="input"
        aria-label="Card name"
        value={draft}
        // Opened by a press of the pencil, so typing can start right away.
        autoFocus
        onChange={(e) => setDraft(e.target.value)}
        onBlur={save}
        onKeyDown={(e) => {
          if (e.key !== 'Escape') return
          cancelled.current = true
          onDone()
        }}
      />
      {update.error && <ErrorNote error={update.error} />}
    </form>
  )
}

/** A card's name, renamed in place from the pencil beside it. */
export function CardName({ id, name }: Named) {
  const [renaming, setRenaming] = useState(false)
  if (renaming) return <NameField id={id} name={name} onDone={() => setRenaming(false)} />
  return (
    <span className="card-name">
      <span className="payoff-name">{name}</span>
      <button
        type="button"
        className="rename-btn"
        aria-label={`Rename ${name}`}
        onClick={() => setRenaming(true)}
      >
        <Icon name="pencil" size={14} />
      </button>
    </span>
  )
}
