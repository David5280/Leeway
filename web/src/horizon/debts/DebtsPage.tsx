// Debts in the new look: when they are gone, a slider for what is paid a
// month that moves that date and the interest at once, and a drawing of every
// debt falling to nothing. Then what the cards really did over the last few
// paychecks, and below, the debts themselves, up close: what they cost, the
// plans to pay them, and the terms of each.

import { useMemo, useState, type ReactNode } from 'react'
import { useAction } from '../../api/hooks'
import type { DebtPlans } from '../../api/client'
import { Shell } from '../../components/Shell'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { DebtCards } from '../../pages/plan/cards/DebtCards'
import { PLAN_SECTIONS } from '../../pages/plan/sections'
import { Cards } from '../Cards'
import '../horizon.css'
import { LoansThatEnd } from '../LoansThatEnd'
import type { Horizon } from '../outcome'
import { Problem, WIDE } from '../Page'
import './debts.css'
import { CardsLately } from './CardsLately'
import { CheaperRate } from './CheaperRate'
import { Closer } from './Closer'
import { DateMoves } from './DateMoves'
import { DebtsHeadline, OwedOnly } from './DebtsHeadline'
import { DebtsReadout } from './DebtsReadout'
import { FallingDebts } from './FallingDebts'
import { PayMore } from './PayMore'
import { InvestedBeside } from './InvestedBeside'
import {
  costsOf,
  gainOf,
  joiningOf,
  monthsDrawn,
  payoffOf,
  rowsOf,
  type DebtsAhead,
} from './payoff'
import { WhatToPayWith } from './WhatToPayWith'
import { WhenGone } from './WhenGone'
import { WorthItsFee } from './WorthItsFee'

export function DebtsPage() {
  const horizon = useAction('get_horizon')
  const plans = useAction('plan_debt_payoff', {})
  const error = horizon.error ?? plans.error
  const planned = useMemo(() => horizon.data && payoffOf(horizon.data, 0), [horizon.data])
  const owing = planned && planned.debts.length > 0
  const lately = (
    <>
      <CardsLately debtFreeDate={plans.data?.yourPlan?.debtFreeDate ?? null} />
      <WhatToPayWith />
      <WorthItsFee />
    </>
  )
  return (
    <Shell sections={PLAN_SECTIONS}>
      <div className="hz">
        {horizon.data && owing && (
          <UntilGone horizon={horizon.data} planned={planned} plans={plans.data} lately={lately} />
        )}
        {horizon.data && plans.data && !owing && (
          <OwnSchedule horizon={horizon.data} plans={plans.data} lately={lately} />
        )}
        {error && !(horizon.data && plans.data) && (
          <Problem>Leeway couldn’t work out your debts just now. {error.message}</Problem>
        )}
      </div>
      <Cards title="Your debts, up close">
        <DebtCards drawnAbove />
      </Cards>
    </Shell>
  )
}

/** The debts worth paying early, from now until the last is gone, at the pace picked. */
function UntilGone({
  horizon,
  planned,
  plans,
  lately,
}: {
  horizon: Horizon
  planned: DebtsAhead
  plans: DebtPlans | undefined
  /** What the cards really did over the last few paychecks, what to pay with now, and what holding one costs. */
  lately: ReactNode
}) {
  const wide = useMediaQuery(WIDE)
  const [moreCents, setMore] = useState(0)
  const [month, setMonth] = useState(0)
  const now = useMemo(() => payoffOf(horizon, moreCents)!, [horizon, moreCents])
  const span = monthsDrawn(planned, now)
  const looked = Math.min(month, span)
  const rows = plans ? rowsOf(horizon.today, now, plans) : []
  const pace = { horizon, planned, now, moreCents, gain: gainOf(planned, now) }
  return (
    <>
      {/* The readout stays in sight down to the end of this part, so what it does not read is in the next. */}
      <div className="hz-view">
        <DebtsHeadline
          today={horizon.today}
          now={now}
          rows={rows}
          leftOut={plans?.leftOut ?? []}
          joining={joiningOf(horizon, now)}
          costs={costsOf(horizon, now)}
        />
        <DebtsReadout today={horizon.today} now={now} month={looked} />
        <section className="hz-wide" aria-labelledby="falling">
          <h2 id="falling">What you owe, month by month</h2>
          <p className="hz-hint">
            {moreCents === 0
              ? 'Move along it to see any month ahead.'
              : 'The dashed line is your plan.'}
          </p>
          <FallingDebts {...pace} span={span} month={looked} wide={wide} onMonth={setMonth} />
          {/* Right under the drawing, so a phone shows both while it is dragged. */}
          <PayMore {...pace} onMore={setMore} />
        </section>
      </div>
      <div className="hz-view">
        <Closer horizon={horizon} />
        <DateMoves horizon={horizon} />
        {lately}
        <WhenGone rows={rows} span={span} missing={plans?.needsDetails ?? []} />
        <CheaperRate horizon={horizon} />
        <InvestedBeside horizon={horizon} />
        <BillLoans />
      </div>
    </>
  )
}

/** The loans and leases no account shows here, only a bill. */
const BillLoans = () => (
  <LoansThatEnd title="Loans and leases you pay as bills">
    Once one is paid off, what you paid on it goes to the rest of your list.
  </LoansThatEnd>
)

/** Nothing worth paying early, or no plan yet: what is owed, each on its own schedule. */
function OwnSchedule({
  horizon,
  plans,
  lately,
}: {
  horizon: Horizon
  plans: DebtPlans
  lately: ReactNode
}) {
  const rows = rowsOf(horizon.today, null, plans)
  const span = monthsDrawn(plans.minimumsOnly)
  return (
    <div className="hz-view">
      <OwedOnly planned={horizon.ahead !== null} rows={rows} leftOut={plans.leftOut} />
      {lately}
      <WhenGone rows={rows} span={span} missing={plans.needsDetails} />
      <BillLoans />
    </div>
  )
}
