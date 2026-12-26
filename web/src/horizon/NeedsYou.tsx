// What needs the owner now beside the best move: the same rows as Heads up on
// the current Home (widgets/useHeadsUp.ts), side by side where there is room.
// Shows nothing when nothing does.

import { useAction } from '../api/hooks'
import { HeadsUpList } from '../widgets/Alerts'
import { useHeadsUp } from '../widgets/useHeadsUp'

export function NeedsYou() {
  const { data: budget } = useAction('get_budget', { offset: 0 })
  const headsUp = useHeadsUp(budget)
  if (!headsUp) return null
  return (
    <section className="hz-alerts" aria-label="Heads up">
      <HeadsUpList headsUp={headsUp} />
    </section>
  )
}
