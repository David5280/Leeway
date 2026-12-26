// The drawings Ask Leeway can put under an answer: each is the one on the
// screen the answer links to, with how things stand where it is looked at,
// and can be moved along the same way. Each reads what it draws from the same
// cached reads as its page, and draws nothing until it has something to show.

import { useMemo, useState, type ReactNode } from 'react'
import type { Playbook } from '../../api/client'
import { useAction } from '../../api/hooks'
import { usePaydayPlaybook } from '../../api/playbook'
import { useApp } from '../../lib/app'
import { todayIn } from '../../lib/dates'
import { retirementPlan } from '../../../../server/src/domain/retirement/plan'
import { BillsReadout } from '../bills/BillsReadout'
import { DayLine } from '../bills/DayLine'
import { stemsOf } from '../bills/stems'
import { weeksOf } from '../bills/weeks'
import { DebtsReadout } from '../debts/DebtsReadout'
import { FallingDebts } from '../debts/FallingDebts'
import { monthsDrawn, payoffOf } from '../debts/payoff'
import { flowLines, PaycheckFlow } from '../plan/PaycheckFlow'
import { PaycheckReadout } from '../plan/PaycheckReadout'
import { Crossing, CrossingKey } from '../retirement/Crossing'
import { farthestAge, plannedAgeOf, stoppingWith, wholeWay } from '../retirement/stop'
import { StopReadout } from '../retirement/StopReadout'
import { Climbs } from '../spending/Climbs'
import { DayReadout } from '../spending/DayReadout'
import { PlanKept } from '../spending/PlanKept'
import {
  latestStretches,
  planRecord,
  SHOWN,
  todayIn as todayOf,
  type SpendingLately,
  type Spot,
} from '../spending/view'
import { ALL_DAYS, behindOf } from '../wealth/behind'
import { BehindYou } from '../wealth/BehindYou'
import { WealthReadout } from '../wealth/WealthReadout'

/** A drawing whose page gives it its title. */
const Titled = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="hz-wide" aria-label={title}>
    <h2>{title}</h2>
    {children}
  </section>
)

/** Each paycheck's spending, climbing toward its plan. */
export function SpendingPicture() {
  const { data } = useAction('get_spending_lately')
  return data && data.stretches.length > 0 ? <SpendingClimbs all={data} /> : null
}

function SpendingClimbs({ all }: { all: SpendingLately }) {
  const lately = useMemo(() => latestStretches(all, SHOWN.narrow), [all])
  const [spot, setSpot] = useState<Spot>(() => todayOf(lately))
  return (
    <>
      <Climbs lately={lately} spot={spot} wide={false} onSpot={setSpot}>
        <PlanKept record={planRecord(all)} by={all.by} />
      </Climbs>
      <DayReadout lately={lately} spot={spot} />
    </>
  )
}

/** The weeks ahead, with everything due on them. */
export function BillsPicture() {
  const { data } = useAction('get_forecast')
  const [day, setDay] = useState(0)
  const weeks = data && weeksOf(data)
  if (!weeks || stemsOf(weeks).length === 0) return null
  return (
    <>
      <DayLine weeks={weeks} day={day} wide={false} onDay={setDay} />
      <BillsReadout weeks={weeks} day={day} monthlyCents={undefined} />
    </>
  )
}

/** Where every dollar of this paycheck goes. */
export function PaycheckPicture() {
  const { data } = usePaydayPlaybook()
  return data?.split ? <PaycheckJobs split={data.split} /> : null
}

function PaycheckJobs({ split }: { split: NonNullable<Playbook['split']> }) {
  const [picked, setPicked] = useState<number | null>(null)
  return (
    <>
      <Titled title="Every dollar’s job">
        <PaycheckFlow split={split} picked={picked} onPick={setPicked} />
      </Titled>
      <PaycheckReadout
        split={split}
        line={picked === null ? null : (flowLines(split)[picked] ?? null)}
      />
    </>
  )
}

/** What is owed, falling to nothing at the plan's pace. */
export function DebtsPicture() {
  const { data: horizon } = useAction('get_horizon')
  const [month, setMonth] = useState(0)
  const planned = useMemo(() => horizon && payoffOf(horizon, 0), [horizon])
  if (!horizon || !planned || planned.debts.length === 0) return null
  return (
    <>
      <Titled title="What you owe, month by month">
        <FallingDebts
          horizon={horizon}
          planned={planned}
          now={planned}
          moreCents={0}
          span={monthsDrawn(planned)}
          month={month}
          wide={false}
          onMonth={setMonth}
        />
      </Titled>
      <DebtsReadout today={horizon.today} now={planned} month={month} />
    </>
  )
}

/** What the owner is worth and owes, all the way to today. */
export function WorthPicture() {
  const { timeZone } = useApp().settings
  const { data: worth } = useAction('get_net_worth', { days: ALL_DAYS })
  const [day, setDay] = useState<number | null>(null)
  const behind = useMemo(() => worth && behindOf(worth, todayIn(timeZone)), [worth, timeZone])
  if (!worth || !behind) return null
  return (
    <>
      <Titled title="How you got here">
        <BehindYou behind={behind} wide={false} day={day} onDay={setDay} />
      </Titled>
      <WealthReadout
        worth={worth}
        behind={behind}
        future={null}
        looking={day === null ? null : { part: 'behind', day }}
      />
    </>
  )
}

/** What stopping at each age would pay, against what the owner lives on. */
export function RetirementPicture() {
  const { data } = useAction('project_retirement')
  const { data: horizon, error } = useAction('get_horizon')
  const [tried, setTried] = useState<number | null>(null)
  const facts = data?.plan.facts
  const stopping = useMemo(() => facts && stoppingWith(facts, horizon, 0), [facts, horizon])
  // The plan's free money joins the savings, so it waits to hear of it or that it can't be read.
  const settled = horizon || error
  if (!facts || !stopping || !settled) return null
  const plannedAge = plannedAgeOf(facts, stopping)
  const atAge = tried ?? stopping.ages.mid ?? plannedAge
  return (
    <>
      <Titled title="When it covers your life">
        <CrossingKey hasPension={retirementPlan(facts).hasPension} />
        <Crossing
          stopping={stopping}
          to={farthestAge(stopping, plannedAge)}
          atAge={atAge}
          wide={false}
          onAge={setTried}
        />
      </Titled>
      <StopReadout
        way={wholeWay(facts, stopping, atAge)}
        needMonthlyCents={stopping.needMonthlyCents}
      />
    </>
  )
}
