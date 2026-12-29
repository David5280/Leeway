// Under a splurge that fun money does not cover: the same purchase on a
// store's 0% payment plan, for a few usual lengths. Worked out here as the
// price is typed, by the server's own function.

import { useState } from 'react'
import { payOverTime } from '../../../server/src/domain/horizon/payOverTime'
import { PayOverTimeWords } from '../components/PayOverTimeWords'
import { PLAN_MONTHS, USUAL_MONTHS, type PlanMonths } from '../lib/payOverTime'
import type { Horizon } from './outcome'

export function SplurgeOverTime({ horizon, cents }: { horizon: Horizon; cents: number }) {
  const [months, setMonths] = useState<PlanMonths>(USUAL_MONTHS)
  if (!horizon.ahead) return null
  return (
    <div className="hz-over-time">
      <div className="hz-asks" role="group" aria-label="Or pay over time">
        <p aria-hidden="true">Or pay over time:</p>
        {PLAN_MONTHS.map((option) => (
          <button
            key={option}
            type="button"
            className="hz-chip"
            aria-pressed={option === months}
            onClick={() => setMonths(option)}
          >
            {option} months
          </button>
        ))}
      </div>
      <p aria-live="polite">
        <PayOverTimeWords
          paid={payOverTime(horizon.ahead, cents, Number(months))}
          today={horizon.today}
        />
      </p>
    </div>
  )
}
