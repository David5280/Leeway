// "What if I spent less here?": a slider from none to all of what a category
// usually takes in a month, and what the freed money does to the debt, the
// owner's list and retirement. Only a look: nothing is saved.

import { useId, useState } from 'react'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import { Moved } from '../Moved'
import { AS_PLANNED, outcomeOf, type Horizon, type Outcome } from '../outcome'
import { aMonth, withFreed } from './trim'
import type { CategoryRow } from './view'

/** The slider moves by this much a month. */
const STEP_CENTS = 500

export function Trim({
  row,
  usual,
  days,
  horizon,
}: {
  row: Pick<CategoryRow, 'categoryId' | 'name'>
  /** What it usually takes over `days`; null when that is not known. */
  usual: number | null
  days: number
  horizon: Horizon | undefined
}) {
  const [lessCents, setLess] = useState(0)
  const { money } = useApp()
  const label = useId()
  const usualMonthCents = usual === null ? 0 : aMonth(usual, days)
  const most = Math.floor(usualMonthCents / STEP_CENTS) * STEP_CENTS
  return (
    <div className="hz-trim">
      {most > 0 && horizon?.ahead && (
        <>
          <label id={label}>
            It usually takes <Money cents={usualMonthCents} /> a month. Try spending less:
            <input
              type="range"
              min={0}
              max={most}
              step={STEP_CENTS}
              value={lessCents}
              aria-valuetext={`${money(lessCents)} less a month`}
              onChange={(event) => setLess(Number(event.target.value))}
            />
          </label>
          <p aria-live="polite">
            <Freed horizon={horizon} lessCents={lessCents} />
          </p>
        </>
      )}
      <Link to={paths.category(row.categoryId!)} className="hz-link">
        {row.name}: budget and purchases
      </Link>
    </div>
  )
}

/** What that much less each month adds up to. */
function Freed({ horizon, lessCents }: { horizon: Horizon; lessCents: number }) {
  if (lessCents === 0) return 'Slide it to see what the money could do instead.'
  const freed = withFreed(horizon, lessCents)
  const outcome = outcomeOf(freed, AS_PLANNED)
  return (
    <>
      <strong>
        <Money cents={lessCents} /> less a month
      </strong>{' '}
      goes to your list instead.{' '}
      {outcome.owedCents > 0 && <Moved horizon={freed} outcome={outcome} />}{' '}
      <AddedLater before={horizon} outcome={outcome} />
    </>
  )
}

/** What the freed money adds by retirement, as a range. */
function AddedLater({ before, outcome }: { before: Horizon; outcome: Outcome }) {
  const { later } = before
  if (!later || !outcome.addedBand) return null
  const low = outcome.addedBand.low - later.addedBand.low
  const high = outcome.addedBand.high - later.addedBand.high
  if (low <= 0) return null
  return (
    <>
      Kept up and invested after that, it could add{' '}
      <strong className="hz-tone-save">
        <Money cents={low} /> to <Money cents={high} />
      </strong>{' '}
      by age {later.atAge}, in today’s dollars.
    </>
  )
}
