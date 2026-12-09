// Deleting a conversation, asked twice: the quick questions (Start over) or
// a topic. Focus never falls to the top of the page: asking moves it to
// Keep, the safe choice; Keep brings it back to the first button; and once
// deleted, the conversation and these buttons are gone, so onDone puts it
// somewhere useful (the question box).

import { useEffect, useRef, useState } from 'react'
import { useActionMutation } from '../../api/hooks'

export function AskTwice({
  label,
  question,
  busy,
  onConfirm,
}: {
  /** The first button, like "Start over". */
  label: string
  /** Asked before deleting, like "Delete this topic?". */
  question: string
  busy: boolean
  onConfirm: () => void
}) {
  const [sure, setSure] = useState(false)
  const start = useRef<HTMLButtonElement>(null)
  const keep = useRef<HTMLButtonElement>(null)
  // Set only by a choice, so focus never moves when the screen first draws.
  const chosen = useRef(false)

  useEffect(() => {
    if (!chosen.current) return
    const target = sure ? keep : start
    target.current?.focus()
  }, [sure])

  const choose = (next: boolean) => {
    chosen.current = true
    setSure(next)
  }

  if (!sure) {
    return (
      <button ref={start} type="button" className="btn small ghost" onClick={() => choose(true)}>
        {label}
      </button>
    )
  }
  return (
    <div className="row" style={{ gap: 8 }}>
      <span className="small muted">{question}</span>
      <button type="button" className="btn small" disabled={busy} onClick={onConfirm}>
        Delete
      </button>
      <button ref={keep} type="button" className="btn small ghost" onClick={() => choose(false)}>
        Keep
      </button>
    </div>
  )
}

/** Deletes the quick questions; topics stay. */
export function StartOver({ onCleared }: { onCleared: () => void }) {
  const clear = useActionMutation('clear_chat')
  return (
    <AskTwice
      label="Start over"
      question="Delete your quick questions? Topics stay."
      busy={clear.isPending}
      onConfirm={() => clear.mutate({}, { onSuccess: onCleared })}
    />
  )
}
