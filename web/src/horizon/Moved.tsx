// What a choice of the owner's changes against the plan, in one or two plain
// sentences: the interest it adds or saves, when the debt is paid off, and
// how much later or sooner their whole list is done.

import { CARDS } from '../../../server/src/domain/horizon/ahead'
import { listDoneIn } from '../../../server/src/domain/horizon/later'
import { Money } from '../components/design/Money'
import type { Horizon, Outcome } from './outcome'
import { useDoneDate } from './picture/GoalsAhead'

/** Under a dollar either way is the rounding of a month, not a cost. */
const ROUNDING_CENTS = 100

/** "a month" or "3 months". */
export const monthsWords = (months: number) => (months === 1 ? 'a month' : `${months} months`)

/** How the end of the whole list moves, in words; nothing while it stays put or was never in sight. */
function listMoved(planned: number | null, now: number | null): string {
  if (planned === null || planned === now) return ''
  if (now === null) return ' Your whole list is then never done.'
  const months = monthsWords(Math.abs(now - planned))
  return ` Your whole list is done ${months} ${now > planned ? 'later' : 'sooner'}.`
}

export function Moved({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const doneDate = useDoneDate(horizon.today)
  if (!outcome.ahead) return null
  const { now, planned } = outcome.ahead
  const cents = now.interestCents - planned.interestCents
  const debtMonth = now.doneIn[CARDS] ?? null
  if (debtMonth === null) return <>At this pace your debt is never paid off.</>
  return (
    <>
      {Math.abs(cents) < ROUNDING_CENTS ? (
        'It costs no extra interest.'
      ) : (
        <>
          That {cents > 0 ? 'adds' : 'saves'}{' '}
          <strong>
            <Money cents={Math.abs(cents)} /> of interest
          </strong>
          , with your debt paid off {debtMonth === 0 ? 'today' : `in ${doneDate(debtMonth)}`}.
        </>
      )}
      {listMoved(listDoneIn(planned), listDoneIn(now))}
    </>
  )
}
