// Under a "tight" or "not yet" from "Can I afford it?": the same purchase on a
// store's 0% payment plan, for a few usual lengths (try_pay_over_time).
// Nothing until there is a plan to look ahead from.

import { keepPreviousData } from '@tanstack/react-query'
import { useState } from 'react'
import { useAction } from '../../../../api/hooks'
import { PayOverTimeWords } from '../../../../components/PayOverTimeWords'
import { Segmented } from '../../../../components/ui'
import { useApp } from '../../../../lib/app'
import { todayIn } from '../../../../lib/dates'
import { PLAN_MONTHS, USUAL_MONTHS, type PlanMonths } from '../../../../lib/payOverTime'

const OPTIONS = PLAN_MONTHS.map((value) => ({ value, label: `${value} months` }))

export function AffordOverTime({ cents }: { cents: number }) {
  const { settings } = useApp()
  const [months, setMonths] = useState<PlanMonths>(USUAL_MONTHS)
  const input = { amountCents: cents, months: Number(months) }
  const paid = useAction('try_pay_over_time', input, { placeholderData: keepPreviousData }).data
    ?.result
  if (!paid) return null
  return (
    <>
      <Segmented label="Or pay over time" value={months} options={OPTIONS} onChange={setMonths} />
      <p className="small">
        <PayOverTimeWords paid={paid} today={todayIn(settings.timeZone)} />
      </p>
    </>
  )
}
