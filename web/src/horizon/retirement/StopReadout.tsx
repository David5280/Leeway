// How things would stand on stopping at the age tried.

import { Figure, Standing } from '../Standing'
import { roughly } from '../roughly'
import { paysAt, type WholeWay } from './stop'

export function StopReadout({
  way: { stop, pensionLater },
  needMonthlyCents,
}: {
  way: WholeWay
  needMonthlyCents: number | null
}) {
  const pays = paysAt(stop)
  const covers = needMonthlyCents !== null && pays >= needMonthlyCents
  return (
    <Standing
      title={`Stopping at ${stop.age}`}
      note={
        <>
          {needMonthlyCents !== null && !covers && (
            <>It would cover {Math.floor((pays / needMonthlyCents) * 100)}% of what you live on. </>
          )}
          {covers && 'It would cover all of what you live on. '}
          {pensionLater && <>Your pension joins at {pensionLater.age}. </>}
          In today’s dollars, a range and never a promise.
        </>
      }
    >
      <Figure name="Saved" cents={roughly(stop.mid)} />
      <Figure name="Pays a month" cents={roughly(pays)} tone="hz-tone-save" />
      {needMonthlyCents !== null && <Figure name="You live on" cents={needMonthlyCents} />}
    </Standing>
  )
}
