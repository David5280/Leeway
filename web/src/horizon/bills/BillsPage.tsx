// Bills in the new look: what has to leave checking before payday, the weeks
// ahead as one line of days with everything due on it, and which paycheck
// pays what, then what another company may charge less for. Below are the bills and subscriptions themselves, to add, change
// and mark paid, with the trips coming up.

import { useState } from 'react'
import { useAction } from '../../api/hooks'
import type { CashFlow, Forecast } from '../../api/client'
import { Shell } from '../../components/Shell'
import { useMediaQuery } from '../../lib/useMediaQuery'
import { Trips } from '../../pages/plan/Ahead'
import { BillCards } from '../../pages/plan/BillCards'
import { CashFlowCard } from '../../pages/plan/CashFlow'
import { useSpendingSections } from '../../pages/spending/sections'
import { Cards } from '../Cards'
import '../horizon.css'
import { Problem, WIDE } from '../Page'
import { BillsHeadline } from './BillsHeadline'
import { BillsReadout } from './BillsReadout'
import { DayLine } from './DayLine'
import { Paychecks } from './Paychecks'
import './bills.css'
import { ShopAround } from './ShopAround'
import { weeksOf } from './weeks'

export function BillsPage() {
  const forecast = useAction('get_forecast')
  const flow = useAction('get_cash_flow')
  const error = forecast.error ?? flow.error
  return (
    <Shell sections={useSpendingSections()}>
      <div className="hz">
        {forecast.data && flow.data && <WeeksAhead forecast={forecast.data} flow={flow.data} />}
        {error && !(forecast.data && flow.data) && (
          <Problem>Leeway couldn’t read your bills just now. {error.message}</Problem>
        )}
      </div>
      <Cards title="Your bills and subscriptions">
        <BillCards
          lead={<CashFlowCard />}
          ahead={<Trips connected={forecast.data?.connected ?? false} />}
        />
      </Cards>
    </Shell>
  )
}

function WeeksAhead({ forecast, flow }: { forecast: Forecast; flow: CashFlow }) {
  const wide = useMediaQuery(WIDE)
  const [day, setDay] = useState(0)
  const { data: bills } = useAction('list_bills')
  const weeks = weeksOf(forecast)
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <BillsHeadline flow={flow} weeks={weeks} />
          {/* Some events may be missing from the days below, so they say so, quietly. */}
          {forecast.note && (
            <p className="hz-hint" role="status">
              {forecast.note}
            </p>
          )}
        </div>
        <BillsReadout weeks={weeks} day={day} monthlyCents={bills?.monthlyCents} />
        <DayLine weeks={weeks} day={day} wide={wide} onDay={setDay} />
      </div>
      <Paychecks weeks={weeks} />
      <ShopAround />
    </>
  )
}
