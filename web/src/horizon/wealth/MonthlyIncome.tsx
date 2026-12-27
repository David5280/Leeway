// What the savings at the age tried would pay each month, beside what the
// owner spends now, with a slider to try putting in more. Leeway cannot see
// money taken from a paycheck, so while that is unknown it asks for it here,
// where it matters, and never calls the rest a shortfall.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { paths } from '../../routes'
import { About } from '../About'
import { KeepAge } from '../KeepAge'
import type { Future, Tried } from './future'

const MOST_EXTRA = 150_000
const STEP = 2_500

export function MonthlyIncome({
  future,
  tried,
  plannedAge,
  onExtra,
  children,
}: {
  future: Future
  tried: Tried
  /** The age kept in the owner's plan, which another can replace. */
  plannedAge: number
  onExtra: (cents: number) => void
  /** What else the amount tried changes, right under what it pays. */
  children: ReactNode
}) {
  const { money } = useApp()
  const { savings, pension } = future.income
  const pays = savings.mid + pension.mid
  return (
    <div className="hz-income">
      <label>
        Put in{' '}
        <strong>
          <Money cents={tried.extraMonthlyCents} />
        </strong>{' '}
        more each month
        <input
          type="range"
          min={0}
          max={MOST_EXTRA}
          step={STEP}
          value={tried.extraMonthlyCents}
          aria-valuetext={`${money(tried.extraMonthlyCents)} more each month`}
          onChange={(event) => onExtra(Number(event.target.value))}
        />
      </label>
      <p aria-live="polite">
        From age {tried.atAge} it could pay you about{' '}
        <strong className="hz-tone-save">
          <About cents={pays} /> a month
        </strong>
        {pension.mid > 0 && (
          <>
            , <About cents={pension.mid} /> of it from your pension
          </>
        )}
        . {future.laterPension && <PensionLater {...future.laterPension} />}
        {future.target && <Against target={future.target} />}
      </p>
      {future.target && <Gauge future={future} />}
      {children}
      <NotCounted future={future} />
      {tried.atAge !== plannedAge && <KeepAge age={tried.atAge} />}
    </div>
  )
}

/** What a pension that has not started by then adds once it does. */
export const PensionLater = ({ age, monthlyCents }: NonNullable<Future['laterPension']>) => (
  <>
    Your pension adds about <About cents={monthlyCents} /> from age {age}.{' '}
  </>
)

function Against({ target }: { target: NonNullable<Future['target']> }) {
  const { source, monthlyCents, nowMonthlyCents } = target
  if (source === 'entered') {
    return (
      <>
        You want <Money cents={monthlyCents} />.
      </>
    )
  }
  return (
    <>
      You live on about <Money cents={nowMonthlyCents} /> a month now
      {monthlyCents < nowMonthlyCents && (
        <>
          , and would need <Money cents={monthlyCents} /> once your loans are paid off
        </>
      )}
      .
    </>
  )
}

/** The pay it could give as a bar, from slow markets to strong, with a mark at what is wanted. */
function Gauge({ future: { income, target } }: { future: Future }) {
  const { savings, pension } = income
  const most = Math.max(target!.monthlyCents, pension.high + savings.high)
  const part = (cents: number) => `${(cents / most) * 100}%`
  return (
    <span className="hz-gauge hz-income-gauge" aria-hidden="true">
      <span className="hz-bar-parts">
        <span className="hz-bar hz-everyday" style={{ width: part(pension.mid) }} />
        <span className="hz-bar hz-save" style={{ width: part(savings.mid) }} />
        <span
          className="hz-bar hz-save hz-maybe"
          style={{ width: part(pension.high + savings.high - pension.mid - savings.mid) }}
        />
      </span>
      <span className="hz-usual" style={{ left: part(target!.monthlyCents) }} />
    </span>
  )
}

function NotCounted({ future: { payrollUnknown } }: { future: Future }) {
  if (!payrollUnknown) return <p className="hz-hint">Social Security isn’t counted.</p>
  return (
    <p className="hz-hint">
      Two things aren’t counted, so the truth is likely higher: Social Security, and anything your
      job takes from your pay for retirement.{' '}
      <Link to={paths.retirement()} className="hz-link">
        Add your pension or paystub
      </Link>
    </p>
  )
}
