// The month looked at along the bars: what the search came to in it, and how
// that compares with an average one.

import { plural } from '../../../../server/src/lib/words'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { Figure, Standing } from '../Standing'
import { againstAverage, amountOf, type MonthTotal, type Totals, type Way } from './monthTotals'

export function MonthReadout({
  month,
  average,
  way,
}: {
  month: MonthTotal
  average: Totals['averageMonth']
  way: Way
}) {
  const { locale } = useApp().settings
  const over = againstAverage(month, average, way)
  // More than average is a cost for money out, and good news for money in.
  const tone = over !== null && over > 0 === (way === 'income') ? 'hz-tone-save' : 'hz-tone-owe'
  const counted = plural(month.count, 'transaction')
  return (
    <Standing
      title={monthYear(month.start, locale)}
      note={month.current ? `${counted} so far this month.` : `${counted}.`}
    >
      <Figure name={way === 'income' ? 'Came in' : 'Spent'} cents={amountOf(month, way)} />
      {average && <Figure name="Average" cents={amountOf(average, way)} />}
      {over !== null && over !== 0 && (
        <Figure
          name={over > 0 ? 'Over average' : 'Under average'}
          cents={Math.abs(over)}
          tone={tone}
        />
      )}
    </Standing>
  )
}
