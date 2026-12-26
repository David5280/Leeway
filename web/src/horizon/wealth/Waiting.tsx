// What the same amount a month becomes when it starts now, in five years or
// in ten: how much was put in, and how much growth added. The clearest case
// there is for starting small and early.

import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { Money } from '../../components/design/Money'
import { Legend } from '../Legend'
import { About } from '../About'
import { startsOf, type Start } from './future'

/** The amount shown until the owner tries one of their own. */
const EXAMPLE_CENTS = 10_000

const startWords = (wait: number) => (wait === 0 ? 'Start now' : `Start in ${wait} years`)
const total = ({ putInCents, grownCents }: Start) => putInCents + grownCents

export function Waiting({
  facts,
  monthlyCents,
  years,
  atAge,
}: {
  facts: RetirementInput
  /** What the owner tries putting in; 0 shows an example. */
  monthlyCents: number
  years: number
  atAge: number
}) {
  const shown = monthlyCents || EXAMPLE_CENTS
  const starts = startsOf(facts, shown, years)
  const [now, later] = starts
  // With one start there is nothing to compare, and without growth nothing to show.
  if (!now || !later || now.grownCents <= 0) return null
  return (
    <section className="hz-block" aria-labelledby="waiting">
      <h2 id="waiting">
        What <Money cents={shown} /> a month becomes by {atAge}
      </h2>
      <p className="hz-hint">
        Waiting {later.wait} years keeps <Money cents={now.putInCents - later.putInCents} /> in your
        pocket and costs you about <About cents={total(now) - total(later)} />.
      </p>
      <ul className="hz-bars hz-starts">
        {starts.map((start) => (
          <li key={start.wait}>
            <span>{startWords(start.wait)}</span>
            <span className="hz-bar-parts">
              <span className="hz-bar hz-free" style={{ flexGrow: start.putInCents }} />
              <span className="hz-bar hz-save" style={{ flexGrow: start.grownCents }} />
              <span style={{ flexGrow: total(now) - total(start) }} />
            </span>
            <strong>
              <About cents={total(start)} />
            </strong>
          </li>
        ))}
      </ul>
      <Legend
        entries={[
          ['free', 'You put in'],
          ['save', 'Growth adds'],
        ]}
      />
    </section>
  )
}
