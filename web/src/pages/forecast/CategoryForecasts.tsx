// Each budget's forecast, those heading furthest past their budget first:
// one bar each with what is spent, the rest still to come at its pace, and a
// tick where its budget ends, in amber when it lands past the tick. Each row
// opens its category.

import { Link } from 'react-router-dom'
import { Card } from '../../components/design/Card'
import { CategoryIcon } from '../../components/design/CategoryIcon'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { Progress } from '../../components/ui'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import { forecastBar, type CategoryForecast } from './forecast'

export function CategoryForecasts({ list }: { list: CategoryForecast[] }) {
  return (
    <Card static="list" label="Each budget's forecast" className="stack-sm">
      <SectionHead icon="budgets" title="Each budget" />
      <p className="small muted">The solid part is spent; the light part is still to come.</p>
      {list.map((one) => (
        <ForecastRow key={one.row.categoryId} one={one} />
      ))}
    </Card>
  )
}

function ForecastRow({ one }: { one: CategoryForecast }) {
  const { money } = useApp()
  const bar = forecastBar(one)
  const over = one.overCents > 0
  return (
    <Link to={paths.category(one.row.categoryId)} className="sub-row clickrow">
      <span className="row-between sub-row-top">
        <CategoryIcon category={one.row} size="sm" />
        <span className="grow stack-sm sub-row-words">
          <span className="ellipsis sub-row-name">{one.row.name}</span>
          <span className={`small ${over ? 'warn' : 'muted'}`}>
            {over ? (
              <>
                <Money cents={one.overCents} /> past its budget
              </>
            ) : (
              <>
                <Money cents={one.budgetCents - one.landsCents} /> to spare
              </>
            )}
          </span>
        </span>
        <span className="stack-sm sub-row-cost">
          <Money cents={one.landsCents} tone={over ? 'warn' : undefined} />
          <span className="small muted">
            of <Money cents={one.budgetCents} />
          </span>
        </span>
      </span>
      <Progress
        percent={bar.spent}
        reserved={bar.toCome}
        marker={bar.budget}
        color={over ? 'var(--warn)' : one.row.color}
        aria-label={`${one.row.name}: spent ${money(one.spentCents)}, landing near ${money(one.landsCents)} of ${money(one.budgetCents)}`}
      />
    </Link>
  )
}
