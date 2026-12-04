// Wealth's overview at a glance, under net worth and what it is made of: a
// card for each section with a figure worth seeing first, each opening that
// section. How much of your pay you save, with its last few months as a
// line; when the debts are gone (DebtsWidget, as Home can show it); and cash
// in checking that could earn more, with how much of checking payday needs.

import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { Sparkline } from '../../components/design/Sparkline'
import { Progress } from '../../components/ui'
import { fromFirstMonth, usualRate } from '../../lib/rates'
import { paths } from '../../routes'
import { TabCard, TabCardWaiting } from '../../widgets/TabCard'
import { shareOf } from '../../widgets/TabVisuals'
import { RATE_MONTHS } from '../plan/SavingsRate'

/** The share of pay saved in a usual month, beside the owner's target when there is one. */
export function SavingGlance() {
  const rates = useAction('get_savings_rates', { months: RATE_MONTHS })
  const name = 'Saving'
  if (!rates.data) return <TabCardWaiting name={name} error={rates.error} />
  const months = fromFirstMonth(rates.data.months)
  const usual = usualRate(months)
  const target = rates.data.targetPercent
  // Only months with a rate draw a point: an unknown one is not a zero.
  const known = months.flatMap((month) => (month.percent === null ? [] : [month.percent]))
  return (
    <TabCard
      name={name}
      to={paths.savings()}
      figure={usual === null ? 'Not yet' : `${usual}%`}
      visual={<Sparkline values={known} area />}
    >
      <span className="muted">
        {usual === null
          ? 'A rate shows once a month with pay and saving ends'
          : 'of pay, in a usual month'}
        {target !== null && `, aiming for ${target}%`}
      </span>
    </TabCard>
  )
}

/** Cash in checking that payday does not need, and what it could earn; nothing when none is spare. */
export function IdleCashGlance() {
  const idle = useAction('get_idle_cash')
  const name = 'Idle cash'
  if (!idle.data) return <TabCardWaiting name={name} error={idle.error} />
  // As on Idle cash itself: saying nothing is the answer when no cash is spare.
  if (!idle.data.suggested) return null
  const check = idle.data
  return (
    <TabCard
      name={name}
      to={paths.idleCash()}
      figure={<Money cents={check.idleCents} />}
      visual={
        <>
          <Progress
            percent={shareOf(check.neededCents, check.checkingCents)}
            color="var(--accent)"
            decorative
          />
          <span className="small muted">
            <Money cents={check.neededCents} /> of <Money cents={check.checkingCents} /> in checking
            is needed by payday
          </span>
        </>
      }
    >
      <span className="muted">
        could earn about <Money cents={check.yearlyInterestCents} /> a year in savings
      </span>
    </TabCard>
  )
}
