// The one line on what the dates in the picture count on: the owner's budgets,
// and where the way they usually spend would get them instead. Said once, and
// only when the two end in different months.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { paths } from '../../routes'
import type { Horizon, Outcome } from '../outcome'
import { USUAL_MONTH } from '../plan/monthSteps'
import { useDoneDate } from './GoalsAhead'
import { entryName } from './goalMarks'
import { paceGap } from './pace'

export function UsualPace({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const doneDate = useDoneDate(horizon.today)
  const usualCents = horizon.ahead?.usual?.monthlyCents ?? null
  if (usualCents !== null && usualCents <= 0) return <Overspent cents={-usualCents} />
  const gap = outcome.ahead && paceGap(outcome.ahead)
  if (!gap) return null
  const { id, usualMonth, later, moreInterestCents } = gap
  const [what, done] = id === CARDS ? ['your debt', 'paid off'] : [entryName(horizon, id), 'done']
  return (
    <p className="hz-pace">
      {later && 'These dates count on your budgets. '}
      The way you usually spend, {what} is{' '}
      {usualMonth === null ? (
        <strong>never {done}</strong>
      ) : (
        <>
          {done} {!later && 'sooner, '}in <strong>{doneDate(usualMonth)}</strong>
          {moreInterestCents > 0 && (
            <>
              , for <Money cents={moreInterestCents} /> more interest
            </>
          )}
        </>
      )}
      . <SeeMonth />
    </p>
  )
}

const SeeMonth = () => (
  <Link to={{ pathname: paths.horizonPlan(), hash: USUAL_MONTH }}>
    See where a usual month goes
  </Link>
)

/** A usual month that spends all it brings in, or more: none of the dates come true on it. */
const Overspent = ({ cents }: { cents: number }) => (
  <p className="hz-pace">
    These dates count on your budgets. The way you usually spend, a month{' '}
    {cents > 0 ? (
      <>
        costs{' '}
        <strong>
          <Money cents={cents} /> more than it brings in
        </strong>
      </>
    ) : (
      'leaves nothing for them'
    )}
    . <SeeMonth />
  </p>
)
