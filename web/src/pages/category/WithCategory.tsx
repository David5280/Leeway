// The category an address names, with its budget row for the period picked, or
// what to say while it loads and once it is gone. Both category pages, the
// current one and the rebuilt one, are drawn inside it.

import type { ReactNode } from 'react'
import { Link, useParams } from 'react-router-dom'
import type { Budget, Category, CategoryBudget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { useScreenName } from '../../components/ask/AskProvider'
import { Shell } from '../../components/Shell'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { periodLabel, periodWord } from '../../lib/format'
import { paths } from '../../routes'
import { useSpendingPeriod } from '../spending/period'

/** What a category's page is drawn from. */
export interface CategoryShown {
  category: Category
  categories: Category[]
  /** Its line in the period's budget; none for a transfer. */
  row: CategoryBudget | undefined
  period: Budget['period']
  /** This category's last period to the same day, for the trend. */
  previousCents: number
  /** Whether the period is over, so its budget is shown and not changed. */
  past: boolean
  /** The period's days, like "Oct 1 to 31". */
  dates: string
  /** "this month" now, "in Oct 1 to 31" looking back, for the figures that name it. */
  when: string
}

export function WithCategory({ children }: { children: (shown: CategoryShown) => ReactNode }) {
  const { settings } = useApp()
  const { id = '' } = useParams()
  const [offset] = useSpendingPeriod()
  const categories = useAction('list_categories')
  const budget = useAction('get_budget', { offset })
  const category = categories.data?.find((c) => c.id === id)
  // Ask Leeway names the category, not only its kind: "Ask about Category: Groceries".
  useScreenName(category && `Category: ${category.name}`)

  if (categories.isSuccess && !category) {
    return (
      <Shell>
        <p className="empty">
          That category is gone. <Link to={paths.spending(offset)}>All categories</Link>
        </p>
      </Shell>
    )
  }
  if (!category || !budget.data) {
    return (
      <Shell>
        <LoadingOrError error={categories.error ?? budget.error} />
      </Shell>
    )
  }
  const { period, previous } = budget.data
  const isThis = (row: { categoryId: string | null }) => row.categoryId === id
  const past = period.offset !== 0
  const dates = periodLabel(period.start, period.end, settings.locale)
  return children({
    category,
    categories: categories.data ?? [],
    row: budget.data.categories.find(isThis),
    period,
    previousCents: previous.categories.find(isThis)?.spentToDateCents ?? 0,
    past,
    dates,
    when: past ? `in ${dates}` : `this ${periodWord(settings.period.kind)}`,
  })
}
