// One whole drawn as its parts: a strip of colors, each part as wide as its
// share, then (ShareRows) the parts by name with their share and amount. The
// strip is decoration for the eye; the rows say the same in words, so color
// never carries it alone. Spending's Where it went, Subscriptions and Wealth's
// makeup all draw with it (styles/spending.css).

import type { CSSProperties } from 'react'
import { shareText } from '../../lib/money'
import { Money } from '../design/Money'

/** One part of a whole. */
export interface StripPart {
  key: string
  label: string
  cents: number
  /** A hex color or a theme variable. */
  color: string
  /** Its part of the whole, 0 to 1. */
  part: number
}

/** The parts side by side in one strip, each as wide as its amount. */
export function ShareStrip({ parts }: { parts: readonly StripPart[] }) {
  return (
    <span className="share-strip" aria-hidden="true">
      {parts.map((part) => (
        <span
          key={part.key}
          className="share-part"
          style={{ '--c': part.color, flexGrow: part.cents } as CSSProperties}
        />
      ))}
    </span>
  )
}

/** The parts by name: a dot in the strip's color, the name, its share and its amount. */
export function ShareRows({ parts }: { parts: readonly StripPart[] }) {
  return (
    <span className="share-rows">
      {parts.map((part) => (
        <span key={part.key} className="share-row">
          <span
            className="share-dot"
            style={{ '--c': part.color } as CSSProperties}
            aria-hidden="true"
          />
          <span className="grow ellipsis">{part.label}</span>
          <span className="small muted share-percent">{shareText(part.part)}</span>
          <Money cents={part.cents} />
        </span>
      ))}
    </span>
  )
}
