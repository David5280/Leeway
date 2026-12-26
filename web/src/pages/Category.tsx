// One category in depth: this period, its history, its transactions and settings.
// Opened from a past period on Spending (?period=-1), it shows that period's
// figures and leads back to it. Leeway keeps no budget history, so there the
// budget is shown but not changed: a change would change today's budget.
// Its other settings, rules and rollover are not per period, so they stay.

import { Link } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { Icon } from '../components/ui'
import { useApp } from '../lib/app'
import { categoryStatus } from '../lib/categoryStatus'
import { groupNames } from '../lib/groups'
import { paths } from '../routes'
import { History, InThisCategory } from './category/History'
import {
  CategoryRollover,
  CategoryRules,
  CategorySettings,
  DeleteCategory,
} from './category/Manage'
import { ThisPeriod } from './category/ThisPeriod'
import { WithCategory, type CategoryShown } from './category/WithCategory'

export function CategoryPage() {
  return (
    <WithCategory>{(shown) => <CategoryDetail key={shown.category.id} {...shown} />}</WithCategory>
  )
}

function CategoryDetail({
  category,
  categories,
  row,
  period,
  previousCents,
  past,
  dates,
  when,
}: CategoryShown) {
  const { money, settings } = useApp()
  const status = row ? categoryStatus(row, money) : null
  return (
    <Shell>
      <Link to={paths.spending(period.offset)} className="linkbtn row" style={{ gap: 4 }}>
        <Icon name="back" size={16} /> All categories
      </Link>
      <div>
        <h1 className="row">
          <span
            className="dot"
            style={{ background: category.color, width: 14, height: 14 }}
            aria-hidden="true"
          />
          {category.name}
        </h1>
        {past && (
          <p className="muted">
            {dates}. Budgets are today&apos;s, so they change on the current period.
          </p>
        )}
        {status && <span className={status.className}>{status.text}</span>}
        {category.kind === 'transfer' && (
          <span className="muted">Transfers never count toward spending or income.</span>
        )}
      </div>
      {row && <ThisPeriod row={row} period={period} previousCents={previousCents} when={when} />}
      <div className="grid">
        <History category={category} row={row} />
        <InThisCategory category={category} period={period} when={when} />
      </div>
      <div className="grid">
        <CategorySettings
          category={category}
          groups={groupNames(categories, settings.locale)}
          budgetLocked={past}
        />
        <div className="span-half stack">
          {category.kind === 'expense' && <CategoryRollover category={category} />}
          <CategoryRules category={category} categories={categories} />
          <DeleteCategory category={category} />
        </div>
      </div>
    </Shell>
  )
}
