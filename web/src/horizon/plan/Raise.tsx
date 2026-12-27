// "If you get a raise": how much of it to live on, drawn as how much of the
// owner's life their savings would cover by the age they plan to stop. A
// raise all lived on costs more than it looks, since the life it buys has to
// be paid for later too, so that is said beside what keeping some of it
// brings. Only a look: it changes nothing.

import { useId, useMemo, useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { coveredShare, raiseWays, type RaiseWay } from '../../../../server/src/domain/horizon/raise'
import { retirementPlan, type RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { uncountedIn } from '../../../../server/src/domain/retirement/stopping'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { parseMoney } from '../../lib/format'
import { paths } from '../../routes'
import { monthsWords } from '../Moved'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../picture/GoalsAhead'
import { uncountedWords } from '../WorkAChoice'

/** Shown first, so there is something to look at before anything is typed. */
const EXAMPLE = '300'
/** The part lived on until the owner says otherwise. */
const LIVED_SHARE = 0.5
/** The slider moves by $10, or by $1 in a raise too small for that. */
const STEP_CENTS = 1_000
const SMALL_CENTS = 20_000

export function Raise({ today, ahead }: { today: string; ahead: NonNullable<Horizon['ahead']> }) {
  const retirement = useAction('project_retirement').data?.plan.facts
  const id = useId()
  const [typed, setTyped] = useState(EXAMPLE)
  const [lived, setLived] = useState<number | null>(null)
  const cents = Math.max(0, parseMoney(typed) ?? 0)
  const step = cents < SMALL_CENTS ? 100 : STEP_CENTS
  // Lived on is what the slider was last left at, never more than the raise.
  const livedCents = Math.min(lived ?? Math.round((cents * LIVED_SHARE) / step) * step, cents)
  const ways = useMemo(
    () => (retirement ? raiseWays({ ahead, retirement }, cents, livedCents) : null),
    [ahead, retirement, cents, livedCents],
  )
  if (!retirement) return null
  return (
    <section className="hz-usual-month" aria-labelledby={`${id}-title`}>
      <div>
        <h2 id={`${id}-title`}>If you get a raise</h2>
        {ways ? (
          <>
            <div className="hz-splurge">
              <label htmlFor={id}>More in each month’s pay, after tax</label>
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
                  <Brings ways={ways} chosen={chosenOf(ways, livedCents)} today={today} />
                </p>
                <LivedOn {...{ cents, livedCents, step }} onLive={setLived}>
                  <AllLivedOn ways={ways} />{' '}
                  <RestsOn usual={ahead.usual !== null} retirement={retirement} />
                </LivedOn>
              </>
            )}
          </>
        ) : (
          <p className="hz-usual-said">
            Leeway can show how much of your later life a raise could pay for, once it knows{' '}
            <Link to={paths.retirement()} className="hz-link">
              when you were born and what you live on
            </Link>
            .
          </p>
        )}
      </div>
      {ways && cents > 0 && <Ways ways={ways} today={today} />}
    </section>
  )
}

/** The way the owner chose, among those drawn. */
const chosenOf = (ways: RaiseWay[], livedCents: number): RaiseWay =>
  ways.find((way) => way.id !== 'none' && way.livedCents === livedCents)!

/** What the way chosen brings, against no raise at all. */
function Brings({ ways, chosen, today }: { ways: RaiseWay[]; chosen: RaiseWay; today: string }) {
  const doneDate = useDoneDate(today)
  const none = ways[0]!
  const { debtsGoneIn } = chosen
  const soonerMonths =
    none.debtsGoneIn === null || debtsGoneIn === null ? 0 : none.debtsGoneIn - debtsGoneIn
  const more = coveredShare(chosen) >= coveredShare(none)
  return (
    <>
      At {chosen.atAge},{' '}
      <strong className={more ? 'hz-tone-save' : 'hz-tone-owe'}>{coveredWords(chosen)}</strong> of
      what you live on could be covered without working, against {coveredWords(none)} with no raise.
      {soonerMonths > 0 && (
        <>
          {' '}
          Your debt is gone in <strong>{doneDate(debtsGoneIn)}</strong>, {monthsWords(soonerMonths)}{' '}
          sooner.
        </>
      )}
    </>
  )
}

const coveredWords = (way: RaiseWay) => `${Math.round(coveredShare(way) * 100)}%`

/** The slider for how much of the raise is lived on, with what that means under it. */
function LivedOn({
  cents,
  livedCents,
  step,
  onLive,
  children,
}: {
  cents: number
  livedCents: number
  step: number
  onLive: (cents: number) => void
  children: ReactNode
}) {
  const { money } = useApp()
  const label = useId()
  return (
    <div className="hz-slide hz-for-fun">
      <label id={label}>
        Live on{' '}
        <strong>
          <Money cents={livedCents} />
        </strong>{' '}
        of it, keep{' '}
        <strong>
          <Money cents={cents - livedCents} />
        </strong>
        <input
          type="range"
          min={0}
          max={cents}
          step={step}
          value={livedCents}
          aria-valuetext={`${money(livedCents)} lived on, ${money(cents - livedCents)} kept`}
          onChange={(event) => onLive(Number(event.target.value))}
        />
      </label>
      <p className="hz-hint">{children}</p>
    </div>
  )
}

/** Why living on all of a raise can leave the owner further from done than no raise. */
function AllLivedOn({ ways }: { ways: RaiseWay[] }) {
  const all = ways.find((way) => way.id === 'all')!
  if (coveredShare(all) >= coveredShare(ways[0]!))
    return <>What you keep goes to your debts and goals first, then to savings.</>
  return (
    <>
      Living on all of it leaves you further behind than no raise: life costs more, and nothing more
      is saved for it.
    </>
  )
}

function RestsOn({ usual, retirement }: { usual: boolean; retirement: RetirementInput }) {
  return (
    <>
      An estimate {usual ? 'at your usual pace' : 'on your budgets'}, in today’s dollars, not
      counting {uncountedWords(uncountedIn(retirementPlan(retirement)))}
      {retirement.pensions.length > 0 && ', or what a raise adds to your pension'}.
    </>
  )
}

/** Each way as a bar of how much of life it covers; full is all of it. */
function Ways({ ways, today }: { ways: RaiseWay[]; today: string }) {
  return (
    <div>
      <p className="hz-hint">A full bar is all you live on, covered without working.</p>
      <ul className="hz-lasts">
        {ways.map((way) => (
          <li key={way.id}>
            <span>
              <WayName way={way} />
            </span>
            <strong>{coveredWords(way)} covered</strong>
            <span className="hz-covered hz-save" aria-hidden="true">
              <span className="hz-bar" style={{ width: `${coveredShare(way) * 100}%` }} />
            </span>
            <span className="hz-stair-about">
              <Money cents={way.paysCents} /> of <Money cents={way.needCents} /> a month at{' '}
              {way.atAge}
              <LeadsTo way={way} today={today} />
            </span>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** When the debts are gone and work is a choice, for the ones in sight. */
function LeadsTo({ way: { debtsGoneIn, workAge }, today }: { way: RaiseWay; today: string }) {
  const doneDate = useDoneDate(today)
  return (
    <>
      {debtsGoneIn === null && '. Debt never gone at this pace'}
      {debtsGoneIn !== null && debtsGoneIn > 0 && `. Debt gone in ${doneDate(debtsGoneIn)}`}
      {workAge !== null && `. Work a choice at ${workAge}`}
    </>
  )
}

function WayName({ way: { id, livedCents } }: { way: RaiseWay }) {
  if (id === 'none') return 'No raise'
  if (id === 'all') return 'Live on all of it'
  if (id === 'keep') return 'Keep all of it'
  return (
    <>
      Live on <Money cents={livedCents} />
    </>
  )
}
