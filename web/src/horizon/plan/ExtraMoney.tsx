// "If extra money comes in": type what a refund or a bonus comes to, and see
// where every dollar of it does the most (extra.ts), what that brings, and
// the true price of keeping some for fun. Only a look: it changes nothing.

import { useId, useState, type ReactNode } from 'react'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { parseMoney } from '../../lib/format'
import { monthsWords } from '../Moved'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../picture/GoalsAhead'
import { changeFrom, extraSteps, putToWork, type ExtraAtWork } from './extra'
import { Stairs } from './Stairs'

/** Shown first, so there is something to look at before anything is typed. */
const EXAMPLE = '1000'
/** The part kept for fun until the owner says otherwise. */
const FUN_SHARE = 0.1
/** The slider moves by $10, or by $1 in an amount too small for that. */
const STEP_CENTS = 1_000
const SMALL_CENTS = 20_000
/** Under a dollar either way is the rounding of a month, not a cost. */
const ROUNDING_CENTS = 100

export function ExtraMoney({
  today,
  ahead,
}: {
  today: string
  ahead: NonNullable<Horizon['ahead']>
}) {
  const id = useId()
  const [typed, setTyped] = useState(EXAMPLE)
  const [kept, setKept] = useState<number | null>(null)
  const cents = Math.max(0, parseMoney(typed) ?? 0)
  const step = cents < SMALL_CENTS ? 100 : STEP_CENTS
  // Kept is what the slider was last left at, never more than there is.
  const funCents = Math.min(kept ?? Math.round((cents * FUN_SHARE) / step) * step, cents)
  const atWork = putToWork(ahead, cents - funCents)
  return (
    <section className="hz-usual-month" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`}>If extra money comes in</h2>
        <div className="hz-splurge">
          <label htmlFor={id}>A refund, a bonus or a gift of</label>
          <input
            id={id}
            inputMode="decimal"
            value={typed}
            onChange={(event) => setTyped(event.target.value)}
          />
        </div>
        {cents > 0 && (
          <>
            <p className="hz-usual-said" role="status">
              <Brings {...{ today, atWork }} planned={ahead.plan} />
            </p>
            <Fun {...{ cents, funCents, step }} onKeep={setKept}>
              <FunPrice of={atWork} without={putToWork(ahead, cents)} funCents={funCents} />
            </Fun>
          </>
        )}
      </div>
      {cents > 0 && <Stairs steps={extraSteps(atWork, ahead.plan, funCents)} />}
    </section>
  )
}

/** What putting it to work brings, against the plan without it. */
function Brings({
  today,
  atWork,
  planned,
}: {
  today: string
  atWork: ExtraAtWork
  planned: ExtraAtWork['ahead']
}) {
  const doneDate = useDoneDate(today)
  const { savedCents, soonerMonths } = changeFrom(planned, atWork.ahead)
  const done = atWork.ahead.doneIn[CARDS] ?? null
  if (atWork.uses.length === 0) {
    return atWork.leftCents > 0
      ? 'Everything on your list is done already.'
      : 'All of it is for fun.'
  }
  if (!atWork.uses.some((use) => use.to === 'debt')) return 'Here is what it does for your goals.'
  const saves = (
    <>
      saves about{' '}
      <strong className="hz-tone-save">
        <Money cents={savedCents} />
      </strong>{' '}
      in interest
    </>
  )
  if (done === 0) return <>It pays off your debt today and {saves}.</>
  if (soonerMonths <= 0) {
    return (
      <>
        It {saves}. Your debt is paid off in <strong>{doneDate(done)}</strong>.
      </>
    )
  }
  return (
    <>
      Your debt is paid off in <strong>{doneDate(done)}</strong>, {monthsWords(soonerMonths)}{' '}
      sooner, and it {saves}.
    </>
  )
}

/** The slider for what is kept for fun, with what that costs under it. */
function Fun({
  cents,
  funCents,
  step,
  onKeep,
  children,
}: {
  cents: number
  funCents: number
  step: number
  onKeep: (cents: number) => void
  children: ReactNode
}) {
  const { money } = useApp()
  const label = useId()
  return (
    <div className="hz-slide hz-for-fun">
      <label id={label}>
        Keep{' '}
        <strong>
          <Money cents={funCents} />
        </strong>{' '}
        of it for fun
        <input
          type="range"
          min={0}
          max={cents}
          step={step}
          value={funCents}
          aria-valuetext={money(funCents)}
          onChange={(event) => onKeep(Number(event.target.value))}
        />
      </label>
      <p className="hz-hint">{children} An estimate, as if it came in today.</p>
    </div>
  )
}

/** What keeping some for fun costs, against putting all of it to work. */
function FunPrice({
  of,
  without,
  funCents,
}: {
  of: ExtraAtWork
  without: ExtraAtWork
  funCents: number
}) {
  if (funCents === 0) return <>All of it goes to work.</>
  const { savedCents, soonerMonths } = changeFrom(without.ahead, of.ahead)
  const costsCents = -savedCents
  if (costsCents < ROUNDING_CENTS) return <>Keeping it costs no interest. Enjoy it.</>
  return (
    <>
      Keeping it costs about <Money cents={costsCents} /> in interest
      {soonerMonths < 0 && `, and your debt is paid off ${monthsWords(-soonerMonths)} later`}. Your
      call.
    </>
  )
}
