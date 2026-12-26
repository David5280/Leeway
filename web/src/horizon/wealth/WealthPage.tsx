// Wealth in the new look: what the owner is worth and how they got here, and
// what it could become by the age they stop working. They can drag that age,
// or try putting in more, and see what it would pay them each month. Nothing
// is kept until they press for it. Under the picture is what it is built from:
// investments, a home or car, savings, pensions and the assumptions made.

import { useMemo, useState } from 'react'
import { useAction } from '../../api/hooks'
import { BirthYearForm } from '../../components/BirthYearForm'
import { Shell } from '../../components/Shell'
import type { NetWorth } from '../../../../server/src/domain/netWorth'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { paths } from '../../routes'
import { IdleCashCard } from '../../pages/plan/IdleCash'
import { OwnedCard } from '../../pages/plan/owned/OwnedCard'
import { RetirementFacts } from '../../pages/plan/retirement/RetirementSection'
import { SavingsRateCard } from '../../pages/plan/SavingsRate'
import { InvestmentMixCard } from '../../pages/wealth/InvestmentMixCard'
import { Cards } from '../Cards'
import { WEALTH_SECTIONS } from '../../pages/wealth/sections'
import '../horizon.css'
import { Legend } from '../Legend'
import type { Horizon } from '../outcome'
import { Foot, Problem, useSectionsHere } from '../Page'
import { AheadOfYou } from './AheadOfYou'
import { behindOf, type Behind } from './behind'
import { BehindYou } from './BehindYou'
import { freeLater, futureOf, type Future, type Tried } from './future'
import { KeptMonths } from './KeptMonths'
import { MadeOf } from './MadeOf'
import { MonthlyIncome } from './MonthlyIncome'
import { Waiting } from './Waiting'
import './wealth.css'
import { WealthHeadline } from './WealthHeadline'
import { WealthReadout, type Looking } from './WealthReadout'

/** Every range Leeway keeps: the picture shows all of the way to today. */
const ALL_DAYS = 3660
/** The picture reaches this age, or a few years past a later plan. */
const FAR_AGE = 72
const PAST_PLAN = 5
/** The oldest age a plan can stop working (retirement/assumptions.ts). */
const OLDEST = 85

export function WealthPage() {
  const worth = useAction('get_net_worth', { days: ALL_DAYS })
  const retirement = useAction('project_retirement')
  const { data: horizon } = useAction('get_horizon')
  const read = worth.data && retirement.data
  const error = worth.error ?? retirement.error
  const sections = useSectionsHere(WEALTH_SECTIONS)
  return (
    <Shell sections={sections}>
      <div className="hz">
        {read && (
          <Wealth
            worth={worth.data}
            facts={retirement.data.plan.facts}
            today={retirement.data.asOf}
            horizon={horizon}
          />
        )}
        {error && !read && (
          <Problem>Leeway couldn’t read what you’re worth just now. {error.message}</Problem>
        )}
      </div>
      {read && (
        <Cards title="What it is built from">
          <InvestmentMixCard />
          <OwnedCard />
          <SavingsRateCard />
          <IdleCashCard />
          <RetirementFacts view={retirement.data} />
        </Cards>
      )}
      <Foot to={paths.wealth()} />
    </Shell>
  )
}

function Wealth({
  worth,
  facts,
  today,
  horizon,
}: {
  worth: NetWorth
  facts: RetirementInput
  today: string
  horizon: Horizon | undefined
}) {
  const plannedAge = facts.assumptions.retirementAge
  const [tried, setTried] = useState<Tried>({ atAge: plannedAge, extraMonthlyCents: 0 })
  const [looking, setLooking] = useState<Looking>(null)
  const behind = useMemo(() => behindOf(worth, today), [worth, today])
  const free = useMemo(() => freeLater(horizon), [horizon])
  const future = useMemo(() => futureOf(facts, tried, free), [facts, tried, free])
  const onAge = (atAge: number) => {
    setTried({ ...tried, atAge })
    setLooking({ part: 'ahead', age: atAge })
  }
  return (
    <>
      <div className="hz-view">
        <div className="hz-lead">
          <WealthHeadline
            worth={worth}
            behind={behind}
            future={future}
            extraMonthlyCents={tried.extraMonthlyCents}
          />
        </div>
        <WealthReadout worth={worth} behind={behind} future={future} looking={looking} />
        <div className="hz-picture hz-wealth-picture">
          <div className="hz-here">
            {behind && (
              <WayHere
                behind={behind}
                day={looking?.part === 'behind' ? looking.day : null}
                onDay={(day) => setLooking({ part: 'behind', day })}
              />
            )}
            <KeptMonths />
          </div>
          <section className="hz-part" aria-labelledby="ahead">
            <h2 id="ahead">What it could become</h2>
            {future ? (
              <WayAhead
                facts={facts}
                tried={tried}
                free={free}
                future={future}
                age={looking?.part === 'ahead' ? looking.age : null}
                onAge={onAge}
                onLook={(age) => setLooking({ part: 'ahead', age })}
                onExtra={(extraMonthlyCents) => setTried({ ...tried, extraMonthlyCents })}
              />
            ) : (
              <>
                <p className="hz-hint">Your birth year is all it needs to look ahead.</p>
                <BirthYearForm />
              </>
            )}
          </section>
        </div>
      </div>
      <div className="hz-low hz-wealth-low">
        <MadeOf />
        {future && (
          <Waiting
            facts={facts}
            monthlyCents={tried.extraMonthlyCents}
            years={future.years.length - 1}
            atAge={tried.atAge}
          />
        )}
      </div>
    </>
  )
}

function WayHere(props: { behind: Behind; day: number | null; onDay: (day: number) => void }) {
  return (
    <section className="hz-part" aria-labelledby="behind">
      <h2 id="behind">How you got here</h2>
      <p className="hz-hint">When what you owe grows, what you’re worth falls by as much.</p>
      <BehindYou {...props} />
    </section>
  )
}

function WayAhead({
  facts,
  tried,
  free,
  future,
  age,
  onAge,
  onLook,
  onExtra,
}: {
  facts: RetirementInput
  tried: Tried
  free: ReturnType<typeof freeLater>
  future: Future
  age: number | null
  onAge: (age: number) => void
  onLook: (age: number) => void
  onExtra: (cents: number) => void
}) {
  const now = future.years[0]!.age
  const { retirementAge } = facts.assumptions
  const farthest = Math.min(OLDEST, Math.max(FAR_AGE, retirementAge + PAST_PLAN, now + PAST_PLAN))
  // Every year the picture has room for, so working longer is drawn too.
  const { years } = futureOf(facts, { ...tried, atAge: farthest }, free)!
  return (
    <>
      <Legend
        entries={[
          ['had', 'What you have now, growing'],
          ...(free ? ([['save', 'Your free money, once your list is done']] as const) : []),
        ]}
      />
      <AheadOfYou
        years={years}
        mark={{ atAge: tried.atAge, least: now + 1, most: farthest, onAge }}
        age={age}
        onLook={onLook}
      />
      <MonthlyIncome future={future} tried={tried} plannedAge={retirementAge} onExtra={onExtra} />
    </>
  )
}
