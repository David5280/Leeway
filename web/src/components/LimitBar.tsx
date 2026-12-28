// What was spent of the spending limit, as one bar: each category in its own
// color, the most first, with a tick where the limit is, so anything past the
// tick is over. Under it, every category by name and amount, the same list the
// sheet behind it opens (lib/spendingLimit.ts limitPlaces). It can sit inside a
// card's button, so it is built of spans; the bar is hidden from screen
// readers, as the words under it say each amount.

import type { CSSProperties } from 'react'
import { LIMIT_WORDS, limitPlaces, limitSplit, type SpendingLimit } from '../lib/spendingLimit'
import { Money } from './design/Money'

/** Past this share of the bar the tick's label hangs to its left, or it would run off the edge. */
const TURN_LABEL_AT = 50

export function LimitBar({ limit }: { limit: SpendingLimit }) {
  const { segments, limitPercent } = limitSplit(limit)
  const places = limitPlaces(limit)
  const turned = limitPercent > TURN_LABEL_AT ? ' turned' : ''
  return (
    <span className="limit-bar">
      <span className="limit-mark small muted" aria-hidden="true">
        <span className={`limit-label${turned}`} style={{ left: `${limitPercent}%` }}>
          {LIMIT_WORDS[limit.by].name} <Money cents={limit.limitCents} />
        </span>
      </span>
      <span className="limit-track" aria-hidden="true">
        {segments.map(({ key, color, percent }) => (
          <span
            key={key}
            className="limit-seg"
            style={{ '--c': color, width: `${percent}%` } as CSSProperties}
          />
        ))}
        <span className="tick" style={{ left: `${limitPercent}%` }} />
      </span>
      {places.length > 0 && (
        <span className="limit-key small">
          {places.map(({ key, name, color, cents }) => (
            <span key={key} className="limit-part">
              <span
                className="share-dot"
                style={{ '--c': color } as CSSProperties}
                aria-hidden="true"
              />
              <span className="grow ellipsis">{name}</span> <Money cents={cents} />
            </span>
          ))}
        </span>
      )}
    </span>
  )
}
