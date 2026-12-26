// What the same money each month could do instead of what it does now: for
// the debt, the owner's list and retirement.

import { Money } from '../../components/design/Money'
import { About } from '../About'
import { Moved } from '../Moved'
import { AS_PLANNED, outcomeOf, type Horizon, type Outcome } from '../outcome'
import { withFreed } from './freedMonth'

export function Freed({ horizon, monthlyCents }: { horizon: Horizon; monthlyCents: number }) {
  const freed = withFreed(horizon, monthlyCents)
  const outcome = outcomeOf(freed, AS_PLANNED)
  return (
    <>
      <strong>
        <Money cents={monthlyCents} /> less a month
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
        <About cents={low} /> to <About cents={high} />
      </strong>{' '}
      by age {later.atAge}, in today’s dollars.
    </>
  )
}
