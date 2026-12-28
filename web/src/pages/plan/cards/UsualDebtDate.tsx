// Under a debt free date in the current look: that it counts on the owner's
// budgets, and when their usual spending would get there instead. The same
// months Horizon draws (horizon/picture/pace.ts), so both looks give one date.
// It sits inside a card's button, so it is built of spans.

import { CARDS } from '../../../../../server/src/domain/horizon/ahead'
import { SWING_CENTS } from '../../../../../server/src/domain/horizon/swing'
import { useAction } from '../../../api/hooks'
import { Money } from '../../../components/design/Money'
import { AS_PLANNED, outcomeOf, type Horizon } from '../../../horizon/outcome'
import { useDoneDate } from '../../../lib/useDoneDate'
import { paceGap, type PaceGap } from '../../../horizon/picture/pace'

export function UsualDebtDate() {
  const horizon = useAction('get_horizon').data
  if (!horizon?.ahead?.usual || horizon.ahead.facts.debts.length === 0) return null
  if (horizon.ahead.usual.monthlyCents <= 0) {
    return (
      <span className="small">
        That counts on your budgets. The way you usually spend, a month leaves{' '}
        <b>nothing for your cards</b>.
      </span>
    )
  }
  const { ahead } = outcomeOf(horizon, AS_PLANNED)
  const gap = ahead && paceGap(ahead)
  // Sooner than the plan is good news nobody has to act on.
  if (!gap || gap.id !== CARDS || !gap.later) return null
  return <Later gap={gap} horizon={horizon} />
}

/** The later date with what it costs, and what a little less spending does to it. */
function Later({ gap, horizon }: { gap: PaceGap; horizon: Horizon }) {
  const doneDate = useDoneDate(horizon.today)
  const { usualMonth, moreInterestCents, swing } = gap
  const sooner = swing?.spendingLess ?? null
  return (
    <span className="small">
      That counts on your budgets. The way you usually spend, it is <b>{doneDate(usualMonth)}</b>,
      for <Money cents={moreInterestCents} /> more interest.
      {sooner !== null && sooner < (usualMonth ?? Infinity) && (
        <>
          {' '}
          Spending <Money cents={SWING_CENTS} /> a month less makes it <b>{doneDate(sooner)}</b>.
        </>
      )}
    </span>
  )
}
