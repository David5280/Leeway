// One category in the new look: what it costs in an average month and a year,
// its last twelve months as bars, and a slider for spending less there that
// says what the money would do instead. Below are its budget, its
// transactions and everything that can be changed about it.

import { Link } from 'react-router-dom'
import { DAYS_A_MONTH } from '../../../../server/src/lib/periods'
import { useAction } from '../../api/hooks'
import { Shell } from '../../components/Shell'
import { Icon } from '../../components/ui'
import { useApp } from '../../lib/app'
import { categoryStatus } from '../../lib/categoryStatus'
import { monthYear, shortDate } from '../../lib/format'
import { groupNames } from '../../lib/groups'
import { History, InThisCategory } from '../../pages/category/History'
import {
  CategoryRollover,
  CategoryRules,
  CategorySettings,
  DeleteCategory,
} from '../../pages/category/Manage'
import { ThisPeriod } from '../../pages/category/ThisPeriod'
import { WithCategory, type CategoryShown } from '../../pages/category/WithCategory'
import { monthOf } from '../../pages/transactions/filters'
import { paths } from '../../routes'
import { ActivityHeadline } from '../activity/ActivityHeadline'
import { Months } from '../activity/Months'
import { useJobOf } from '../activity/useJobOf'
import { Cards } from '../Cards'
import '../horizon.css'
import { Problem } from '../Page'
import { Trim } from '../spending/Trim'
import '../spending/spending.css'
import './category.css'

export function CategoryPage() {
  return (
    <WithCategory>{(shown) => <OneCategory key={shown.category.id} {...shown} />}</WithCategory>
  )
}

function OneCategory(shown: CategoryShown) {
  const { settings } = useApp()
  const { category, categories, row, period, previousCents, past, when } = shown
  return (
    <Shell>
      <div className="hz">
        <p className="hz-back">
          <Link to={paths.spending(period.offset)} className="hz-link">
            <Icon name="back" size={16} /> All categories
          </Link>
        </p>
        {/* Moves between the owner's own accounts are no cost to work out. */}
        {category.kind === 'transfer' ? (
          <header className="hz-headline">
            <h1>{category.name}</h1>
            <p className="hz-why">Transfers never count toward spending or income.</p>
          </header>
        ) : (
          <WhatItCosts {...shown} />
        )}
      </div>
      <Cards title={`${category.name}, up close`}>
        {row && <ThisPeriod row={row} period={period} previousCents={previousCents} when={when} />}
        <History category={category} row={row} />
        <InThisCategory category={category} period={period} when={when} />
        <CategorySettings
          category={category}
          groups={groupNames(categories, settings.locale)}
          budgetLocked={past}
        />
        {category.kind === 'expense' && <CategoryRollover category={category} />}
        <CategoryRules category={category} categories={categories} />
        <DeleteCategory category={category} />
      </Cards>
    </Shell>
  )
}

function WhatItCosts({ category, row, period, past, dates }: CategoryShown) {
  const { settings, money } = useApp()
  const { locale } = settings
  const totals = useAction('get_transaction_totals', {
    categoryId: category.id,
    start: period.start,
    end: period.end,
  })
  const horizon = useAction('get_horizon')
  const jobOf = useJobOf()
  // With no budget there is nothing to stand against, and the slider below offers one.
  const status = row && row.budgetCents !== null ? categoryStatus(row, money) : null
  if (!totals.data) {
    return totals.error ? (
      <Problem>Leeway couldn’t add this up just now. {totals.error.message}</Problem>
    ) : null
  }
  const averageCents = totals.data.averageMonth?.spentCents ?? 0
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <ActivityHeadline
            totals={totals.data}
            about={category.kind === 'income' ? `from ${category.name}` : `on ${category.name}`}
            couldGo={jobOf(category.id) === 'fun'}
            when={past ? `in ${dates}` : `since ${shortDate(period.start, locale)}`}
          />
          {status && <p className="hz-say">Its budget: {status.text}.</p>}
          {past && (
            <p className="hz-hint">Budgets are today’s, so they change on the current period.</p>
          )}
        </div>
        <Months totals={totals.data} opensOn={null}>
          {(month) => (
            <Link
              to={paths.activity({ category: category.id, range: monthOf(month) })}
              className="hz-link"
            >
              See all of {monthYear(month, locale)}
            </Link>
          )}
        </Months>
      </div>
      {category.kind === 'expense' && !past && averageCents > 0 && (
        <section className="hz-block hz-less" aria-labelledby="less">
          <h2 id="less">What if you spent less here?</h2>
          <Trim
            categoryId={category.id}
            usual={averageCents}
            days={DAYS_A_MONTH}
            horizon={horizon.data}
          />
        </section>
      )}
    </>
  )
}
