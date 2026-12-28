// Spending in the new look: what can still be spent, and the picture of each
// paycheck's spending climbing toward its plan. Moving along it changes the
// day and the paycheck everything under it tells about. Below that are the
// budgets, to change in place, with the bills and the longer trends.

import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import type { Budget } from '../../api/client'
import { Shell } from '../../components/Shell'
import { categoryRows } from '../../lib/againstUsual'
import { daysBetween, type IsoDate } from '../../lib/dates'
import { easing } from '../../lib/easing'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { paths } from '../../routes'
import { useSpendingSections } from '../../pages/spending/sections'
import '../horizon.css'
import type { Horizon } from '../outcome'
import { Problem, WIDE } from '../Page'
import { Unusual } from '../Unusual'
import { AvoidableFees } from './AvoidableFees'
import { Budgets } from './Budgets'
import { Categories } from './Categories'
import { Climbs } from './Climbs'
import { DayReadout } from './DayReadout'
import { PlanKept } from './PlanKept'
import { Purchases } from './Purchases'
import { Repeating } from './Repeating'
import { SpendingHeadline } from './SpendingHeadline'
import { Tags } from './Tags'
import './spending.css'
import { WhyChanged } from './WhyChanged'
import {
  isToday,
  latestStretches,
  spotAt,
  planRecord,
  SHOWN,
  standingOn,
  todayIn,
  type SpendingLately,
} from './view'

export function SpendingPage() {
  const lately = useAction('get_spending_lately')
  const budget = useAction('get_budget', { offset: 0 })
  const { data: horizon } = useAction('get_horizon')
  const error = lately.error ?? budget.error
  const sections = useSpendingSections()
  return (
    <Shell sections={sections}>
      <div className="hz">
        {lately.data && budget.data && (
          <Spending lately={lately.data} spendable={budget.data.spendable} horizon={horizon} />
        )}
        {error && !(lately.data && budget.data) && (
          <Problem>Leeway couldn’t read your spending just now. {error.message}</Problem>
        )}
      </div>
      {lately.data && budget.data && <Budgets />}
    </Shell>
  )
}

function Spending({
  lately: all,
  spendable,
  horizon,
}: {
  lately: SpendingLately
  spendable: Budget['spendable']
  horizon: Horizon | undefined
}) {
  const wide = useMediaQuery(WIDE)
  const lately = useMemo(() => latestStretches(all, wide ? SHOWN.wide : SHOWN.narrow), [all, wide])
  // The day picked; today until one is.
  const [picked, setPicked] = useState<IsoDate | null>(null)
  const spot = picked
    ? spotAt(lately, daysBetween(lately.stretches[0]!.start, picked))
    : todayIn(lately)
  const running = lately.stretches.length - 1
  const today = isToday(lately, spot)
  const stretch = lately.stretches[spot.stretch]!
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <SpendingHeadline
            spendable={spendable}
            running={lately.stretches[running]!}
            by={lately.by}
            rows={categoryRows(lately, running)}
            easing={easing(lately)}
            horizon={horizon}
          />
          <Link to={paths.year()} className="hz-link">
            See your whole year
          </Link>
        </div>
        <DayReadout lately={lately} spot={spot} />
        <Climbs
          lately={lately}
          spot={spot}
          wide={wide}
          onSpot={(to) => setPicked(standingOn(lately, to).date)}
        >
          <PlanKept record={planRecord(all)} by={all.by} />
        </Climbs>
      </div>
      <div className="hz-low hz-low-spending">
        <div className="hz-beside">
          <Categories lately={lately} stretch={spot.stretch} horizon={horizon} />
          <WhyChanged />
          <Repeating horizon={horizon} />
        </div>
        <div className="hz-beside">
          <Purchases
            day={today ? null : standingOn(lately, spot).date}
            since={lately.stretches[running]!.start}
          />
          <Unusual />
          <AvoidableFees />
          <Tags start={stretch.start} end={stretch.end} />
        </div>
      </div>
    </>
  )
}
