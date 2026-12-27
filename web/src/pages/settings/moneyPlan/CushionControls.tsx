// The starter safety fund (savingsPlan.starterCushionCents): how much to keep
// put by before cards get every spare dollar, and while it fills, how what is
// free is shared between the two.

import { useId, useState, type FormEvent } from 'react'
import { AmountNote, useAmountField } from '../../../components/AmountNote'
import { Setting } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { parseMoney } from '../../../lib/format'
import { typedAmount } from '../../../lib/money'
import { useSave } from '../Section'
import { shareWords } from '../../plan/cards/planText'

/** The most the cushion takes, as the server allows: $100,000. */
const MAX_CUSHION_CENTS = 10_000_000

/** The cushion's amount, saved from its field. */
function CushionAmount({ cents }: { cents: number }) {
  const save = useSave()
  const fieldId = useId()
  const [text, setText] = useState(typedAmount(cents))
  const typed = parseMoney(text)
  const field = useAmountField(text, {
    min: 0,
    max: MAX_CUSHION_CENTS,
    rangeNote: 'Use an amount from $0 to $100,000.',
  })
  const ready = typed !== null && field.note === null && typed !== cents

  function submit(event: FormEvent) {
    event.preventDefault()
    if (ready) save.settings({ savingsPlan: { starterCushionCents: typed } })
  }

  return (
    <form className="stack-sm" onSubmit={submit}>
      <label className="small" htmlFor={fieldId}>
        Starter safety fund
      </label>
      <span className="row wrap">
        <input
          id={fieldId}
          className="input num"
          style={{ width: 130 }}
          inputMode="decimal"
          {...field.inputProps}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <button type="submit" className="btn" disabled={!ready}>
          Save
        </button>
      </span>
      <AmountNote id={field.id} text={field.shown} />
    </form>
  )
}

/**
 * The share slider. It moves freely and saves once let go (or on a key), so
 * dragging it does not save, and recount every figure, at each step.
 */
function ShareSlider({ percent }: { percent: number }) {
  const save = useSave()
  const [shown, setShown] = useState(percent)
  const commit = () => {
    if (shown !== percent) save.settings({ savingsPlan: { cushionSharePercent: shown } })
  }
  return (
    <Setting label="While it fills" hint={shareWords(shown)}>
      <input
        type="range"
        className="plan-share"
        aria-label="Share of what is free that goes to your safety fund"
        aria-valuetext={shareWords(shown)}
        min={0}
        max={100}
        step={5}
        value={shown}
        onChange={(e) => setShown(Number(e.target.value))}
        onPointerUp={commit}
        onLostPointerCapture={commit}
        onKeyUp={commit}
        onBlur={commit}
      />
    </Setting>
  )
}

export function CushionControls() {
  const { starterCushionCents, cushionSharePercent } = useApp().settings.savingsPlan
  return (
    <div className="stack">
      {/* Keyed by the saved value, so a change from elsewhere shows rather than a stale draft. */}
      <CushionAmount key={starterCushionCents} cents={starterCushionCents} />
      {starterCushionCents > 0 ? (
        <ShareSlider key={cushionSharePercent} percent={cushionSharePercent} />
      ) : (
        <p className="small muted">No starter safety fund, so every spare dollar goes to cards.</p>
      )}
    </div>
  )
}
