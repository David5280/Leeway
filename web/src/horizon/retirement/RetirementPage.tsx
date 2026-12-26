// Retirement in the new look: when work could become a choice, and how long
// the savings would last from there. Moving along the first picture tries
// another age, the slider tries living on less, and both pictures follow.
// Nothing is kept until the owner presses for it. Under them is what it all
// rests on: pensions, a paystub and the assumptions made.

import { useId, useMemo, useState } from 'react'
import {
  projectedAge,
  retirementPlan,
  type RetirementInput,
} from '../../../../server/src/domain/retirement/plan'
import { LAST_AGE, uncountedIn } from '../../../../server/src/domain/retirement/stopping'
import { useAction } from '../../api/hooks'
import { BirthYearForm } from '../../components/BirthYearForm'
import { Shell } from '../../components/Shell'
import { Money } from '../../components/design/Money'
import { RetirementFacts } from '../../pages/plan/retirement/RetirementSection'
import { WEALTH_SECTIONS } from '../../pages/wealth/sections'
import { Cards } from '../Cards'
import '../horizon.css'
import { KeepAge } from '../KeepAge'
import { Legend } from '../Legend'
import type { Horizon } from '../outcome'
import { Problem } from '../Page'
import '../wealth/wealth.css'
import { Crossing } from './Crossing'
import { LiveOnLess } from './LiveOnLess'
import './retirement.css'
import { Answer, RetirementHeadline } from './RetirementHeadline'
import {
  farthestAge,
  mostLess,
  stoppingWith,
  triesOf,
  wholeWay,
  type WholeWay as Way,
} from './stop'
import { StopReadout } from './StopReadout'
import { WholeWay } from './WholeWay'

/** Where the pensions, the paystub and the assumptions are on this page. */
const RESTS_ON = 'rests-on'

export function RetirementPage() {
  const retirement = useAction('project_retirement')
  const horizon = useAction('get_horizon')
  // The plan's free money joins the savings, so the answer waits to hear of it or that it can't be read.
  const settled = horizon.data || horizon.error
  return (
    <Shell sections={WEALTH_SECTIONS}>
      <div className="hz">
        {retirement.data && settled && (
          <Retirement facts={retirement.data.plan.facts} horizon={horizon.data} />
        )}
        {retirement.error && !retirement.data && (
          <Problem>Leeway couldn’t look ahead just now. {retirement.error.message}</Problem>
        )}
      </div>
      {retirement.data && (
        <Cards title="What it rests on" id={RESTS_ON}>
          <RetirementFacts view={retirement.data} />
        </Cards>
      )}
    </Shell>
  )
}

function Retirement({ facts, horizon }: { facts: RetirementInput; horizon: Horizon | undefined }) {
  const [lessCents, setLess] = useState(0)
  /** The age the owner tries; null follows the answer. */
  const [tried, setTried] = useState<number | null>(null)
  const planned = useMemo(() => stoppingWith(facts, horizon, 0), [facts, horizon])
  const stopping = useMemo(
    () => stoppingWith(facts, horizon, lessCents),
    [facts, horizon, lessCents],
  )
  const mostCents = mostLess(planned?.needMonthlyCents ?? 0)
  const tries = useMemo(() => triesOf(facts, horizon, mostCents), [facts, horizon, mostCents])
  if (!planned || !stopping) return <AskBirthYear />

  const plan = retirementPlan(facts)
  const { target } = plan.projection!
  const plannedAge = projectedAge(plan.projection!.age, facts.assumptions.retirementAge)
  const answerAge = stopping.ages.mid ?? plannedAge
  const atAge = tried ?? answerAge
  const way = wholeWay(facts, stopping, atAge)
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <RetirementHeadline
            stopping={stopping}
            fromSpending={target?.source === 'spending'}
            uncounted={uncountedIn(plan)}
            plannedAge={plannedAge}
          />
          {uncountedIn(plan) && (
            <a href={`#${RESTS_ON}`} className="hz-link">
              Add your pension or paystub
            </a>
          )}
        </div>
        <StopReadout way={way} needMonthlyCents={stopping.needMonthlyCents} />
        <div className="hz-picture hz-retire-picture">
          <section className="hz-part" aria-labelledby="covers">
            <h2 id="covers">When it covers your life</h2>
            <Legend
              entries={[
                ['save', 'From savings each month'],
                ...(plan.hasPension ? ([['everyday', 'From your pension']] as const) : []),
              ]}
            />
            <Crossing
              stopping={stopping}
              to={farthestAge(planned, plannedAge)}
              atAge={atAge}
              onAge={setTried}
            />
          </section>
          {stopping.needMonthlyCents !== null && (
            <section className="hz-part" aria-labelledby="lasts">
              <h2 id="lasts">How long it lasts</h2>
              <Lasts way={way} needMonthlyCents={stopping.needMonthlyCents} />
            </section>
          )}
        </div>
      </div>
      <div className="hz-retire-next">
        {atAge === plannedAge ? (
          <span className="hz-hint">Your plan is to stop at {plannedAge}.</span>
        ) : (
          <KeepAge age={atAge} />
        )}
        {tried !== null && tried !== answerAge && (
          <button type="button" className="hz-chip" onClick={() => setTried(null)}>
            Back to {answerAge}
          </button>
        )}
      </div>
      {target && (
        <LiveOnLess
          planned={planned}
          plannedAge={plannedAge}
          tried={stopping}
          tries={tries}
          mostCents={mostCents}
          lessCents={lessCents}
          countsTwice={target.source === 'spending'}
          onLess={setLess}
        />
      )}
    </>
  )
}

const AskBirthYear = () => (
  <div className="hz-view">
    <div className="hz-lead">
      <Answer title="When could work be a choice?">
        Your birth year is all Leeway needs to look ahead.
      </Answer>
      <BirthYearForm />
    </div>
  </div>
)

/** Whether the savings last for the age tried, in words, and the drawing that shows it. */
function Lasts({ way, needMonthlyCents }: { way: Way; needMonthlyCents: number }) {
  const words = useId()
  return (
    <>
      <p id={words} className="hz-hint" aria-live="polite">
        Living on <Money cents={needMonthlyCents} /> a month, {lastWords(way.gone)}
      </p>
      <WholeWay way={way} describedBy={words} />
    </>
  )
}

/** How long the savings last in the middle and slow cases, as the end of a sentence. */
export function lastWords({ low, mid }: Way['gone']): string {
  if (low === null) return `your savings last past ${LAST_AGE}, even in slow markets.`
  if (mid === null)
    return `your savings last past ${LAST_AGE}. In slow markets they are gone by ${low}.`
  return `your savings are gone by ${mid}, or by ${low} in slow markets.`
}
