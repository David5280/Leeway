// Where a usual month really goes, as steps down from pay: each part takes its
// piece off what the one before left, so what is left at the bottom can be seen
// to be what the parts did not take. It is what the usual pace on Home runs on.

import { useEffect, useId, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { CARDS, lookAhead } from '../../../../server/src/domain/horizon/ahead'
import { Money } from '../../components/design/Money'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../picture/GoalsAhead'
import { MovedAway } from './MovedAway'
import { Stairs } from './Stairs'
import { gapParts, monthSteps, USUAL_MONTH, type UsualMonthData } from './monthSteps'

type Ahead = NonNullable<Horizon['ahead']>

export function UsualMonth({
  today,
  month,
  ahead,
}: {
  today: string
  month: UsualMonthData
  ahead: Pick<Ahead, 'facts' | 'choice'>
}) {
  const title = useId()
  const section = useRef<HTMLElement>(null)
  const { hash } = useLocation()
  // Home links straight here, and the page is drawn only once its answers are in.
  useEffect(() => {
    if (hash === USUAL_MONTH) section.current!.scrollIntoView()
  }, [hash])
  return (
    <section className="hz-usual-month" ref={section} aria-labelledby={title}>
      <div>
        <h2 id={title}>Where a usual month goes</h2>
        <p className="hz-usual-said">
          <Said leftCents={month.monthlyCents} />
        </p>
        <p className="hz-hint">
          Card interest and minimums come out of what is left. An estimate from how you spend
          lately, with the year’s big costs spread evenly.
        </p>
        <Gap {...{ today, month, ahead }} />
        <MovedAway month={month} />
      </div>
      <Stairs steps={monthSteps(month)} />
    </section>
  )
}

const Said = ({ leftCents }: { leftCents: number }) =>
  leftCents >= 0 ? (
    <>
      About{' '}
      <strong className="hz-tone-save">
        <Money cents={leftCents} />
      </strong>{' '}
      is left for your debt and goals.
    </>
  ) : (
    <>
      It costs{' '}
      <strong className="hz-tone-owe">
        <Money cents={-leftCents} />
      </strong>{' '}
      more than it brings in, so nothing is left for your debt and goals.
    </>
  )

/** What the budgets would leave instead, and what makes up the difference. */
function Gap({
  today,
  month,
  ahead,
}: {
  today: string
  month: UsualMonthData
  ahead: Pick<Ahead, 'facts' | 'choice'>
}) {
  const plannedCents = ahead.facts.monthlyCents
  const parts = gapParts(month, plannedCents)
  return (
    <>
      <p className="hz-gap-said">
        Your budgets would leave{' '}
        <strong>
          <Money cents={plannedCents} />
        </strong>
        {parts.length > 0 ? '. The difference:' : ', about the same.'}
      </p>
      {parts.length > 0 && (
        <ul className="hz-gap">
          {parts.map(({ name, cents }) => (
            <li key={name}>
              <span>{name}</span>
              <strong className={cents < 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
                <Money cents={cents} sign="change" />
              </strong>
            </li>
          ))}
        </ul>
      )}
      {parts.length > 0 && <SaveYearly {...{ today, month, ahead }} />}
    </>
  )
}

/** What saving for the yearly costs makes of the plan's payoff date: later, and one that already holds them. */
function SaveYearly({
  today,
  month,
  ahead: { facts, choice },
}: {
  today: string
  month: UsualMonthData
  ahead: Pick<Ahead, 'facts' | 'choice'>
}) {
  const doneDate = useDoneDate(today)
  const unsavedCents = month.yearlyCents - month.yearlySavedCents
  if (unsavedCents <= 0) return null
  const roomCents = facts.monthlyCents - unsavedCents
  // Nothing to say with no debt, or with no room for them in the budgets.
  const done =
    roomCents > 0 && lookAhead({ ...facts, monthlyCents: roomCents }, choice).doneIn[CARDS]
  return (
    <p className="hz-hint">
      Saving <Money cents={unsavedCents} /> a month for the yearly costs, further down, puts them in
      your plan.
      {done ? (
        <>
          {' '}
          Your debt is then paid off in <strong>{doneDate(done)}</strong>.
        </>
      ) : null}
    </p>
  )
}
