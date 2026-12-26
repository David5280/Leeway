// What was spent of the spending limit, as one bar: everything else, then the
// category most of it went to, with a tick where the limit is, so anything
// past the tick is over. Under it, each part by name and amount. It can sit
// inside a card's button, so it is built of spans; the bar is hidden from
// screen readers, as the words under it say each amount.

import { LIMIT_WORDS, limitSplit, type SpendingLimit } from '../lib/spendingLimit'
import { Money } from './design/Money'

/** Past this share of the bar the tick's label hangs to its left, or it would run off the edge. */
const TURN_LABEL_AT = 50

/** One part in words: its dot, name and amount. */
function Part({ tone, name, cents }: { tone: 'top' | 'rest'; name: string; cents: number }) {
  return (
    <span className="limit-part">
      <span className={`limit-dot ${tone}`} aria-hidden="true" />
      {name} <Money cents={cents} />
    </span>
  )
}

export function LimitBar({ limit }: { limit: SpendingLimit }) {
  const { top, restCents, restPercent, topPercent, limitPercent } = limitSplit(limit)
  const turned = limitPercent > TURN_LABEL_AT ? ' turned' : ''
  return (
    <span className="limit-bar">
      <span className="limit-mark small muted" aria-hidden="true">
        <span className={`limit-label${turned}`} style={{ left: `${limitPercent}%` }}>
          {LIMIT_WORDS[limit.by].name} <Money cents={limit.limitCents} />
        </span>
      </span>
      <span className="limit-track" aria-hidden="true">
        {restPercent > 0 && (
          <span className="limit-seg rest" style={{ width: `${restPercent}%` }} />
        )}
        <span className="limit-seg top" style={{ width: `${topPercent}%` }} />
        <span className="tick" style={{ left: `${limitPercent}%` }} />
      </span>
      {top && (
        <span className="limit-key small">
          <Part tone="top" name={top.name} cents={top.cents} />
          {restCents > 0 && <Part tone="rest" name="Everything else" cents={restCents} />}
        </span>
      )}
    </span>
  )
}
