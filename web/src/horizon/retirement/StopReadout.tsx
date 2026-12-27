// How things would stand on stopping at the age tried.

import { paysAt } from '../../../../server/src/domain/retirement/stopping'
import { Figure, Standing } from '../Standing'
import { roughly } from '../roughly'
import type { WholeWay } from './stop'

export function StopReadout({
  way: { stop, pensionLater },
  needMonthlyCents: nowCents,
}: {
  way: WholeWay
  /** What they live on now, before any loan ends. */
  needMonthlyCents: number | null
}) {
  const { needCents } = stop
  const pays = paysAt(stop)
  const covers = needCents !== null && pays >= needCents
  return (
    <Standing
      title={`Stopping at ${stop.age}`}
      note={
        <>
          {needCents !== null && !covers && (
            <>It would cover {Math.floor((pays / needCents) * 100)}% of what you live on. </>
          )}
          {covers && 'It would cover all of what you live on. '}
          {pensionLater && <>Your pension joins at {pensionLater.age}. </>}
          In today’s dollars, a range and never a promise.
        </>
      }
    >
      <Figure name="Saved" cents={roughly(stop.mid)} />
      <Figure name="Pays a month" cents={roughly(pays)} tone="hz-tone-save" />
      {needCents !== null && (
        <Figure name={needCents === nowCents ? 'You live on' : 'You’d live on'} cents={needCents} />
      )}
    </Standing>
  )
}
