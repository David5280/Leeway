// Home, drawn as the Horizon: the best money move today, and the picture of
// everything it leads to, from the next paychecks to retirement. The owner
// can take hold of it (split today's money their own way, reorder their list,
// try a splurge) and every figure follows, worked out in the browser with the
// server's own rules (outcome.ts). Nothing here is saved or sent anywhere.

import { useMemo, useState } from 'react'
import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { Blocks } from './blocks/Blocks'
import { Headline } from './Headline'
import './horizon.css'
import { JustFinished } from './JustFinished'
import { TODAY, type Moment } from './moment'
import { NeedsYou } from './NeedsYou'
import { AS_PLANNED, outcomeOf, type Choice, type Horizon } from './outcome'
import { Problem } from './Page'
import { drawnStretches } from './picture/layers'
import { Picture } from './picture/Picture'
import { PlanQuestionOnHome } from '../pages/plan/cards/PlanQuestion'
import { Readout } from './Readout'
import { Splurge } from './Splurge'
import { YearTurn } from './year/YearTurn'

export function HorizonPage() {
  const { data, error } = useAction('get_horizon')
  return (
    <Shell>
      <div className="hz">
        {data && <Horizon horizon={data} />}
        {error && !data && (
          <Problem>Leeway couldn’t work this out just now. {error.message}</Problem>
        )}
      </div>
    </Shell>
  )
}

function Horizon({ horizon }: { horizon: Horizon }) {
  const [choice, setChoice] = useState<Choice>(AS_PLANNED)
  const [moment, setMoment] = useState<Moment>(TODAY)
  const outcome = useMemo(() => outcomeOf(horizon, choice), [horizon, choice])
  const stretches = useMemo(() => drawnStretches(horizon, outcome), [horizon, outcome])
  const change = (part: Partial<Choice>) => setChoice((before) => ({ ...before, ...part }))
  const looking = { horizon, outcome, stretches, moment }
  if (!horizon.now.cashKnown) {
    return (
      <>
        <Headline horizon={horizon} outcome={outcome} />
        <NeedsYou />
      </>
    )
  }
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <Headline horizon={horizon} outcome={outcome} />
          <PlanQuestionOnHome />
          <JustFinished horizon={horizon} />
          <YearTurn today={horizon.today} />
          <Splurge
            horizon={horizon}
            outcome={outcome}
            choice={choice}
            onChoice={change}
            onReset={() => setChoice(AS_PLANNED)}
          />
        </div>
        <NeedsYou />
        <Readout {...looking} />
        <Picture {...looking} onMoment={setMoment} onChoice={change} />
      </div>
      <Blocks horizon={horizon} outcome={outcome} onOrder={(order) => change({ order })} />
    </>
  )
}
