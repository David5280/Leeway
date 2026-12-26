// The year ahead under the paycheck: a column per month with a dot per
// paycheck, the months that bring one more than usual in green, and a line
// saying which they are and what the extra paycheck can do. Nothing for pay
// that lands the same number of times every month.

import { fullerMonths } from '../../../../../server/src/domain/pay/payYear'
import type { PayView } from '../../../api/client'
import { useApp } from '../../../lib/app'
import { monthShort, payYearWords } from './payYearText'

export function PayYear({ year }: { year: PayView['year'] }) {
  const { money, settings } = useApp()
  if (!year) return null
  const words = payYearWords(year, money, settings.locale)
  const fuller = new Set(fullerMonths(year).map((month) => month.month))
  return (
    <span className="pay-year">
      {/* The sentence under it says the same in words, so the strip stays out of screen readers. */}
      <span className="pay-year-strip" aria-hidden="true">
        {year.months.map((month) => (
          <span
            key={month.month}
            className={`pay-year-month${fuller.has(month.month) ? ' is-extra' : ''}`}
          >
            <span className="pay-year-dots">
              {month.paydays.map((payday) => (
                <span key={payday} className="pay-year-dot" />
              ))}
            </span>
            <span className="pay-year-label">{monthShort(month.month, settings.locale)}</span>
          </span>
        ))}
      </span>
      {words && <span className="small muted">{words}</span>}
    </span>
  )
}
