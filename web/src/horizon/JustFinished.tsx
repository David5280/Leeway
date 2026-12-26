// The good news when a loan or a plan has had its last payment: its money is
// free again every month, where the plan sends it now, and how much sooner
// that gets the whole list done. Said for a while after, then gone by itself.

import { CARDS, lookAhead } from '../../../server/src/domain/horizon/ahead'
import { listDoneIn } from '../../../server/src/domain/horizon/later'
import { listed, plural } from '../../../server/src/lib/words'
import { Money } from '../components/design/Money'
import type { Horizon } from './outcome'
import { entryName } from './picture/goalMarks'

export function JustFinished({ horizon }: { horizon: Horizon }) {
  const { finished, ahead } = horizon
  if (finished.length === 0) return null
  const cents = finished.reduce((sum, one) => sum + one.monthlyCents, 0)
  return (
    <p className="hz-say hz-finished">
      {listed(finished.map(({ name }) => name))} {finished.length > 1 ? 'are' : 'is'} done, so{' '}
      <strong className="hz-tone-save">
        <Money cents={cents} /> a month
      </strong>{' '}
      is yours again. {ahead && <WhereItGoes horizon={horizon} ahead={ahead} freedCents={cents} />}
    </p>
  )
}

/** The first thing on the list still to do, and the months the freed money takes off all of it. */
function WhereItGoes({
  horizon,
  ahead: { facts, choice, plan },
  freedCents,
}: {
  horizon: Horizon
  ahead: NonNullable<Horizon['ahead']>
  freedCents: number
}) {
  const first = choice.order.find((id) => plan.doneIn[id] !== 0)
  if (first === undefined) return 'Your list is done, so invest it or enjoy it.'
  // The plan already counts it, so without it is the same plan with that much less a month.
  const without = lookAhead({ ...facts, monthlyCents: facts.monthlyCents - freedCents }, choice)
  const [done, later] = [listDoneIn(plan), listDoneIn(without)]
  const sooner = done !== null && later !== null ? later - done : 0
  return (
    <>
      Your plan sends it to {first === CARDS ? 'your debts' : entryName(horizon, first)} first
      {sooner > 0 && `, and your whole list is done ${plural(sooner, 'month')} sooner`}.
    </>
  )
}
