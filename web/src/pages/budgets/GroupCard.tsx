// One group of spending categories in Spending's budgets by category, as a
// card of its own: the group's name and what it spent, then its categories.
// Budgeted ones come first, in full (a bar, the amount, a line on where it
// stands). Ones only tracked follow on one short line each, and those with
// nothing spent this period wait behind a quiet "Show" so they don't crowd
// the ones that matter.

import { useState } from 'react'
import type { Budget, Category, CategoryBudget } from '../../api/client'
import { Money } from '../../components/design/Money'
import { BudgetRow } from './BudgetRow'
import { TrackedRow } from './TrackedRow'

export interface GroupCardProps {
  title: string
  rows: CategoryBudget[]
  budget: Budget
  /** Stored categories by id: the inline budget edits the category's own amount. */
  categories: Map<string, Category>
}

export function GroupCard({ title, rows, budget, categories }: GroupCardProps) {
  const [showingAll, setShowingAll] = useState(false)
  const budgeted = rows.filter((row) => row.budgetCents !== null)
  const tracked = rows.filter((row) => row.budgetCents === null)
  const spending = tracked.filter((row) => row.spentCents !== 0)
  const quiet = tracked.filter((row) => row.spentCents === 0)
  const spentCents = rows.reduce((sum, row) => sum + row.spentCents, 0)

  // The two reads refresh apart; a category the list has not caught up on waits a moment.
  const categoryOf = (row: CategoryBudget) => categories.get(row.categoryId)
  return (
    <section className="group-card" aria-label={title}>
      <header className="group-card-head">
        <h3>{title}</h3>
        <span className="small">
          <Money cents={spentCents} />
          <span className="muted"> spent</span>
        </span>
      </header>
      {budgeted.map((row) => {
        const category = categoryOf(row)
        return (
          category && (
            <BudgetRow key={row.categoryId} row={row} budget={budget} category={category} />
          )
        )
      })}
      {[...spending, ...(showingAll ? quiet : [])].map((row) => {
        const category = categoryOf(row)
        return (
          category && (
            <TrackedRow key={row.categoryId} row={row} budget={budget} category={category} />
          )
        )
      })}
      {quiet.length > 0 && (
        <button
          type="button"
          className="linkbtn small group-card-more"
          aria-expanded={showingAll}
          onClick={() => setShowingAll(!showingAll)}
        >
          {showingAll ? 'Show fewer' : `Show ${quiet.length} more with nothing spent`}
        </button>
      )}
    </section>
  )
}
