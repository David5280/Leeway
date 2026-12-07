// The bill form's "Match payments by" field: the words that mark a payment as
// paying this bill, said plainly, with recent payments that look like it one
// tap away, so nobody has to guess how their bank writes the name.

import { useId } from 'react'
import { useAction } from '../../api/hooks'
import { useDebounced } from '../../lib/useDebounced'
import { isPicked, matchSuggestions, searchWord } from './billMatch'

export function MatchField({
  billName,
  value,
  onChange,
}: {
  billName: string
  value: string
  onChange: (pattern: string) => void
}) {
  const hintId = useId()
  // Waits for the name to settle, so typing it does not search on every key.
  const word = useDebounced(searchWord(billName), 400)
  const recent = useAction(
    'list_transactions',
    { search: word ?? undefined, minAmountCents: 1, limit: 25 },
    { enabled: word !== null },
  )
  const suggestions = word && recent.data ? matchSuggestions(recent.data.transactions, word) : []
  return (
    <div className="field">
      <label className="stack-xs">
        Match payments by
        <input
          className="input"
          maxLength={100}
          placeholder="Like hyundai motor finance"
          aria-describedby={hintId}
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </label>
      <span id={hintId} className="small muted">
        A payment with these words marks the bill paid, and Leeway tells you if the amount changes.
        Leave it blank to skip.
      </span>
      {suggestions.length > 0 && (
        <div className="row wrap" role="group" aria-label="From your recent payments">
          <span className="small muted">From your recent payments:</span>
          {suggestions.map((name) => (
            <button
              key={name}
              type="button"
              className={isPicked(value, name) ? 'chip on' : 'chip'}
              aria-pressed={isPicked(value, name)}
              onClick={() => onChange(name)}
            >
              {name}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
