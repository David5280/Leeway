// Where a usual month really goes, as steps down from pay: each part takes its
// piece off what the one before left, so what is left at the bottom can be seen
// to be what the parts did not take. It is what the usual pace on Home runs on.

import { useEffect, useId, useRef } from 'react'
import { useLocation } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { MovedAway } from './MovedAway'
import {
  gapParts,
  monthSteps,
  USUAL_MONTH,
  type MonthStep,
  type UsualMonthData,
} from './monthSteps'

export function UsualMonth({
  month,
  plannedCents,
}: {
  month: UsualMonthData
  plannedCents: number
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
          Card interest and minimums come out of what is left. An estimate from your last few
          months, holidays aside.
        </p>
        <Gap month={month} plannedCents={plannedCents} />
        <MovedAway month={month} />
      </div>
      <ol className="hz-stairs">
        {monthSteps(month).map((step) => (
          <Step key={step.name} step={step} />
        ))}
      </ol>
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
function Gap({ month, plannedCents }: { month: UsualMonthData; plannedCents: number }) {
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
      {month.yearlyCents > month.yearlySavedCents && parts.length > 0 && (
        <p className="hz-hint">
          Save for the yearly costs, further down, and your plan’s dates count them too.
        </p>
      )}
    </>
  )
}

function Step({ step: { name, tone, cents, from, to, about } }: { step: MonthStep }) {
  const reach = { marginLeft: `${from * 100}%`, marginRight: `${(1 - to) * 100}%` }
  return (
    <li className={`hz-${tone}`}>
      <span>{name}</span>
      <Money cents={cents} />
      <span className="hz-stair" style={reach} />
      {about && <span className="hz-stair-about">{about}</span>}
    </li>
  )
}
