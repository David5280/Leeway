// A category's budget where its spending is seen: the amount, which can be
// typed over, and a press that makes what the slider tries the budget.

import { convertBudget } from '../../../../server/src/lib/periods'
import { useAction, useActionMutation } from '../../api/hooks'
import { CADENCE_LABELS } from '../../components/CategoryForm'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { InlineBudget } from '../../pages/budgets/InlineBudget'

export function BudgetHere({
  categoryId,
  triedCents,
}: {
  categoryId: string
  /** What the slider leaves for a month; null until it is moved. */
  triedCents: number | null
}) {
  const { data: categories } = useAction('list_categories')
  const save = useActionMutation('update_category')
  const category = categories?.find((one) => one.id === categoryId)
  if (!category) return null
  const { budgetCents, budgetCadence } = category
  const each = CADENCE_LABELS[budgetCadence]
  // To the whole dollar and by the category's own week or month, as budgets are kept.
  const tried =
    triedCents === null
      ? null
      : convertBudget(Math.round(triedCents / 100) * 100, 'month', budgetCadence)
  return (
    <div className="hz-budget-here">
      <span>
        Budget: <InlineBudget category={category} shown={budgetCents} />{' '}
        {budgetCents !== null && each}
      </span>
      {tried !== null && tried !== budgetCents && (
        <button
          type="button"
          className="hz-chip"
          disabled={save.isPending}
          onClick={() => save.mutate({ id: categoryId, budgetCents: tried })}
        >
          Make it&nbsp;
          <Money cents={tried} />
          &nbsp;{each}
        </button>
      )}
      <ErrorNote error={save.error} />
    </div>
  )
}
