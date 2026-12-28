// The one line on what the dates in the picture count on: the owner's budgets,
// and where the way they usually spend would get them instead. Said once, and
// only when the two end in different months.

import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { SWING_CENTS, type Swing } from '../../../../server/src/domain/horizon/swing'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { paths } from '../../routes'
import type { Horizon, Outcome } from '../outcome'
import { PARTS } from '../useArrival'
import { useDoneDate } from '../../lib/useDoneDate'
import { entryName } from './goalMarks'
import { paceGap } from './pace'

export function UsualPace({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const doneDate = useDoneDate(horizon.today)
  const usualCents = horizon.ahead?.usual?.monthlyCents ?? null
  if (usualCents !== null && usualCents <= 0) return <Overspent cents={-usualCents} />
  const gap = outcome.ahead && paceGap(outcome.ahead)
  if (!gap) return null
  const { id, usualMonth, later, moreInterestCents, swing } = gap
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
      . <Rough swing={swing} doneDate={doneDate} />
      {later && id === CARDS ? <SeeCloser /> : <SeeMonth />}
    </p>
  )
}

/** How far a little spending moves that date, so a jump from one day to the next is no surprise. */
function Rough({
  swing,
  doneDate,
}: {
  swing: Swing | null
  doneDate: (month: number | null) => string
}) {
  if (!swing) return null
  const { spendingLess, spendingMore } = swing
  const by = <Money cents={SWING_CENTS} />
  return (
    <>
      Spending {by} a month less makes it <strong>{doneDate(spendingLess)}</strong>, and {by} more
      makes it <strong>{spendingMore === null ? 'never' : doneDate(spendingMore)}</strong>.{' '}
    </>
  )
}

/** Debt that is gone later than the plan has it: what in their own spending would change that. */
const SeeCloser = () => (
  <Link to={{ pathname: paths.cardPayoff(), hash: PARTS.closer }}>
    See what would bring it closer
  </Link>
)

const SeeMonth = () => (
  <Link to={{ pathname: paths.plan(), hash: PARTS.usualMonth }}>See where a usual month goes</Link>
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
