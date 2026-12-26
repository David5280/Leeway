// Makes the month a pace gets to the owner's own: each paycheck then holds
// what the debts need for it before fun money (savingsPlan.debtFreeBy). What
// that takes from fun money is worked out by the server first and said beside
// the button, and nothing changes until it is pressed.

import { payoffMonth } from '../../../../server/src/domain/payoff'
import { useAction } from '../../api/hooks'
import { useUpdateSettings } from '../../api/settings'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { monthYear } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { goalWords, MONTHS_AHEAD } from '../../pages/plan/cards/debtFreeText'

/** Dragging tries many months; only one it rests on is worked out. */
const SETTLED_MS = 400

export function AimFor({
  today,
  months,
  onAimed,
}: {
  today: string
  months: number | null
  /** Called once it is saved, when the plan itself goes there. */
  onAimed: () => void
}) {
  const { settings, money } = useApp()
  const update = useUpdateSettings()
  const { cardPlan, debtFreeBy: aimedAt } = settings.savingsPlan
  // A plan of minimums only holds nothing more for a month, and the picker goes no further.
  const reachable = months !== null && months >= 1 && months <= MONTHS_AHEAD
  const by = reachable && cardPlan !== 'minimums' ? payoffMonth(today, months) : null
  const settled = useDebounced(by, SETTLED_MS)
  const preview = useAction(
    'get_money_plan',
    { debtFreeBy: settled },
    { enabled: settled !== null && settled !== aimedAt },
  )
  if (by === null || by === aimedAt) return null
  const goal = settled === by ? preview.data?.debtFreeGoal : null
  return (
    <>
      <button
        type="button"
        className="hz-button"
        disabled={update.isPending}
        onClick={() => update.mutate({ savingsPlan: { debtFreeBy: by } }, { onSuccess: onAimed })}
      >
        Aim for {monthYear(by, settings.locale)}
      </button>
      {goal && <span className="hz-hint">{goalWords(goal, settings.locale, money)}</span>}
      <ErrorNote error={update.error ?? preview.error} />
    </>
  )
}
