// The owner's list on Plan: moved to try, with what each order costs, and
// kept with one press. The cards' own place in it follows the card plan, so
// only the goals' order is kept.

import { useMemo, useState } from 'react'
import { CUSHION, FUND } from '../../../../server/src/domain/horizon/ownersList'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { ErrorNote } from '../../components/ui'
import { useReorderGoals } from '../../pages/plan/goals/useReorderGoals'
import { GoalList } from '../GoalList'
import { AS_PLANNED, outcomeOf, type Horizon } from '../outcome'

/** Entries that are not goals of the owner's own, whose place the plan's choices set. */
const NOT_GOALS = new Set([CARDS, CUSHION, FUND])

export const goalsIn = (order: string[]): string[] => order.filter((id) => !NOT_GOALS.has(id))

export function Goals({ horizon, onAdd }: { horizon: Horizon; onAdd: () => void }) {
  const [order, setOrder] = useState<string[] | null>(null)
  const outcome = useMemo(() => outcomeOf(horizon, { ...AS_PLANNED, order }), [horizon, order])
  const save = useReorderGoals(horizon.today, () => setOrder(null))
  const kept = goalsIn(horizon.ahead!.choice.order)
  const tried = goalsIn(outcome.ahead!.order)
  const moved = tried.some((id, index) => id !== kept[index])
  return (
    <div>
      <GoalList horizon={horizon} outcome={outcome} onOrder={setOrder} onAdd={onAdd} />
      {moved && (
        <button
          type="button"
          className="hz-button"
          disabled={save.isPending}
          // Once kept it is the plan's own order, read again, and there is nothing left to try.
          onClick={() => save.mutate({ ids: tried }, { onSuccess: () => setOrder(null) })}
        >
          Keep my goals in this order
        </button>
      )}
      <ErrorNote error={save.error} />
    </div>
  )
}
