// A spending category with no budget, in Spending's budgets by category: one
// short line with its name (a link to its page), what it spent, and a way to
// give it a budget. It has no bar and no note, since there is nothing to
// measure it against. A past period shows only what it spent: Leeway keeps no
// budget history, so a budget set there would change today's.

import { Link } from 'react-router-dom'
import type { Budget, Category, CategoryBudget } from '../../api/client'
import { Dot } from '../../components/ui'
import { Money } from '../../components/design/Money'
import { paths } from '../../routes'
import { InlineBudget } from './InlineBudget'

export function TrackedRow({
  row,
  category,
  budget,
}: {
  row: CategoryBudget
  category: Category
  budget: Budget
}) {
  return (
    <div className="tracked-row" aria-label={row.name} role="group">
      <Link to={paths.category(row.categoryId, budget.period.offset)} className="tracked-name">
        <Dot color={row.color} />
        <span>{row.name}</span>
      </Link>
      <span className="tracked-figures">
        <Money cents={row.spentCents} />
        <span className="muted"> spent</span>
        {budget.period.offset === 0 && (
          <>
            <span className="muted"> · </span>
            <InlineBudget category={category} shown={null} />
          </>
        )}
      </span>
    </div>
  )
}
