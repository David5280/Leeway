// Plan's "Your next year of paychecks": what bills and everyday spending leave
// of the year's pay, the paycheck to wait for with anything big, the months
// that bring one more, and what each paycheck leaves drawn along one line, so
// a short one is seen months ahead. Not there with fewer than two known.

import { useAction } from '../../../api/hooks'
import { LeftoverBars } from '../../../components/charts/LeftoverBars'
import { Card } from '../../../components/design/Card'
import { SectionHead } from '../../../components/design/SectionHead'
import { UnsavedCosts, YearSummary } from '../../../components/PaycheckYearWords'
import { expectedCosts } from '../../../lib/yearAhead'

const TITLE = 'Your next year of paychecks'
const TONES = { up: 'money-in', down: 'money-problem' }

export function PaycheckYearCard() {
  const year = useAction('get_paycheck_year').data?.year
  if (!year || year.paychecks.length < 2) return null
  return (
    <Card static="chart" label={TITLE} className="stack-sm">
      <SectionHead icon="calendar" title={TITLE} />
      <p>
        <YearSummary year={year} tones={TONES} />
      </p>
      <LeftoverBars paychecks={year.paychecks} />
      <div className="small muted">
        <UnsavedCosts costs={expectedCosts(year)} />
      </div>
    </Card>
  )
}
