// "What if I paid more?": a slider for what goes to the debts a month, from
// their minimums to well past the plan, and three amounts already tried, so
// what each next dollar buys shows at a glance. Only a look, until the owner
// presses to aim for the month it gets to.

import { useId } from 'react'
import { Link } from 'react-router-dom'
import { rateWords } from '../../../../server/src/domain/playbook/splitCards'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import type { Horizon } from '../outcome'
import { AimFor } from './AimFor'
import { moreRange, STEP_CENTS, triesOf, type DebtsAhead, type Gain } from './payoff'

/** Under a dollar either way is the rounding of a month, not a cost. */
const ROUNDING_CENTS = 100

export function PayMore({
  horizon,
  planned,
  now,
  moreCents,
  gain,
  onMore,
}: {
  horizon: Horizon
  planned: DebtsAhead
  now: DebtsAhead
  /** Paid a month above the plan, or below it. */
  moreCents: number
  gain: Gain
  onMore: (moreCents: number) => void
}) {
  const { money } = useApp()
  const label = useId()
  const { least, most } = moreRange(planned)
  // Once today's payment clears them all, there is no later month to pay more in.
  if (!planned.target) return null
  return (
    <div className="hz-pay-more">
      <label id={label}>
        Paying{' '}
        <strong>
          <Money cents={now.monthlyCents} />
        </strong>{' '}
        a month
        <span className="hz-hint">, {againstWords(moreCents, money)}</span>
        <input
          type="range"
          min={least}
          max={most}
          step={STEP_CENTS}
          value={moreCents}
          aria-valuetext={`${money(now.monthlyCents)} a month, ${againstWords(moreCents, money)}`}
          onChange={(event) => onMore(Number(event.target.value))}
        />
      </label>
      <p aria-live="polite">
        {moreCents === 0 ? (
          <Worth horizon={horizon} target={planned.target} />
        ) : (
          <GainWords gain={gain} />
        )}
      </p>
      <ul className="hz-tries" aria-label="What paying more would do">
        {triesOf(horizon, planned).map((one) => (
          <li key={one.moreCents}>
            <button
              type="button"
              className="hz-job"
              aria-pressed={one.moreCents === moreCents}
              onClick={() => onMore(one.moreCents === moreCents ? 0 : one.moreCents)}
            >
              <span className="hz-job-name">
                <Money cents={one.moreCents} /> more
              </span>
              <span className="hz-job-state">{tryWords(one.gain, money)}</span>
            </button>
          </li>
        ))}
      </ul>
      {moreCents !== 0 && (
        <div className="hz-pay-next">
          {moreCents > 0 && (
            <AimFor today={horizon.today} months={now.months} onAimed={() => onMore(0)} />
          )}
          <button type="button" className="hz-chip" onClick={() => onMore(0)}>
            Back to your plan
          </button>
          {moreCents > 0 && (
            <Link to={paths.spending()} className="hz-link">
              <span>
                Find <Money cents={moreCents} /> in your spending
              </span>
            </Link>
          )}
        </div>
      )}
    </div>
  )
}

/** "your plan", or how far above or below it. */
function againstWords(moreCents: number, money: (cents: number) => string): string {
  if (moreCents === 0) return 'as your plan has it'
  return `${money(Math.abs(moreCents))} ${moreCents > 0 ? 'more' : 'less'} than your plan`
}

/** What an extra dollar earns here, and the one thing that beats it. */
function Worth({
  horizon,
  target,
}: {
  horizon: Horizon
  target: NonNullable<DebtsAhead['target']>
}) {
  const matched = horizon.nextDollar.uses[0]?.kind === 'match'
  return (
    <>
      Each extra dollar goes to {target.name} and saves{' '}
      <strong>{rateWords(target.aprBps)} a year</strong>, for certain.
      {matched && ' What your job adds to your retirement plan still beats it, so take that first.'}
    </>
  )
}

/** What the pace picked changes, in a sentence. */
function GainWords({ gain: { monthsSooner, interestCents } }: { gain: Gain }) {
  // Only a plan of minimums on a very large debt never ends, and anything more does.
  if (monthsSooner === null) return 'That gets you there.'
  const when =
    monthsSooner === 0
      ? 'It ends in the same month'
      : `You are done ${plural(Math.abs(monthsSooner), 'month')} ${monthsSooner > 0 ? 'sooner' : 'later'}`
  if (Math.abs(interestCents) < ROUNDING_CENTS) return `${when}, for the same interest.`
  const saves = interestCents > 0
  return (
    <>
      {when} and {saves ? 'save' : 'pay'}{' '}
      <strong className={saves ? 'hz-tone-save' : 'hz-tone-owe'}>
        <Money cents={Math.abs(interestCents)} />
      </strong>{' '}
      {saves ? 'of interest.' : 'more in interest.'}
    </>
  )
}

/** One amount tried, in a few words: "3 months sooner, saves $240". */
function tryWords({ monthsSooner, interestCents }: Gain, money: (cents: number) => string): string {
  if (monthsSooner === null) return 'Gets you there'
  const sooner = monthsSooner > 0 ? `${plural(monthsSooner, 'month')} sooner` : 'Same month'
  return `${sooner}, saves ${money(Math.max(0, interestCents))}`
}
