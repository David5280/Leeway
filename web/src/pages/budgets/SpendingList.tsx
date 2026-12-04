// The spending categories in Spending's budgets by category, one card per
// group (GroupCard.tsx). With group headings, each group gets its card and
// ungrouped categories come last under "Other". Without any, budgeted
// categories get one card and the ones only tracked another. A wide list sets
// the cards in two or three columns without splitting one (styles/categoryGroups.css).

import type { Budget, Category, CategoryBudget } from '../../api/client'
import { groupBy } from '../../lib/groups'
import { GroupCard } from './GroupCard'

interface ListProps {
  rows: CategoryBudget[]
  budget: Budget
  /** Stored categories by id: the inline budget edits the category's own amount. */
  categories: Map<string, Category>
}

interface CardRows {
  /** Unique even when someone names a group "Other" too. */
  key: string
  title: string
  rows: CategoryBudget[]
}

/** Each card's title and rows, in the order the cards read. */
function cardsOf(rows: CategoryBudget[]): CardRows[] {
  if (rows.some((row) => row.group !== null)) {
    return groupBy(rows, (row) => row.group).map(({ group, items }) => ({
      key: group === null ? 'ungrouped' : `group:${group}`,
      title: group ?? 'Other',
      rows: items,
    }))
  }
  const cards = [
    { key: 'budgeted', title: 'Budgeted', rows: rows.filter((row) => row.budgetCents !== null) },
    {
      key: 'tracked',
      title: 'Tracking only',
      rows: rows.filter((row) => row.budgetCents === null),
    },
  ]
  return cards.filter((card) => card.rows.length > 0)
}

export function SpendingList({ rows, budget, categories }: ListProps) {
  if (rows.length === 0) return <p className="empty">No categories yet.</p>
  return (
    <div className="cat-groups">
      {cardsOf(rows).map(({ key, title, rows: cardRows }) => (
        <GroupCard
          key={key}
          title={title}
          rows={cardRows}
          budget={budget}
          categories={categories}
        />
      ))}
    </div>
  )
}
