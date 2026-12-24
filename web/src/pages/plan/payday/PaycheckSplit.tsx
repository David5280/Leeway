// The paycheck split on Payday: every dollar of this paycheck, and of the
// cash already in checking, given a job (bills as one line, each card,
// essentials, fun money, saving; each bill itself is listed under Spending),
// each step with a checkmark once the banks show it done (This paycheck, just
// above, draws the jobs as one bar), and the switch for how cards are paid
// (CardPlanSwitch.tsx). How each card's amount was worked out has a card of its
// own, just below (CardShares.tsx). The amounts are the ones kept on payday, so they hold
// still while the owner follows them. Essentials and fun money are limits,
// so they show what is left, and that much a day until payday, instead of a
// checkmark. What the cards cost a month in interest sits above the steps,
// then every dollar flowing into its step (DollarFlow.tsx); how much to move
// to savings, even $0 and why, sits below them (ToSavings.tsx). Suggestions
// only: Leeway never moves money.

import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { Icon } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { splitDrill } from '../../../lib/drills/split'
import { dayLabel } from '../../../lib/format'
import { CardPlanSwitch } from './CardPlanSwitch'
import { DollarFlow } from './DollarFlow'
import { SUGGESTIONS_ONLY } from './playbookText'
import { ToSavingsRow } from './ToSavings'
import type { ToSavings } from './toSavingsText'
import {
  carriedLabel,
  cardInterest,
  cardInterestWords,
  CHECKS_OFF,
  isLimit,
  isOver,
  isStep,
  JOB_OF,
  linePrecision,
  moneyToPlan,
  progressPercent,
  progressWords,
  shortWords,
  stepReason,
  stepsDone,
  type TrackedLine,
  type TrackedSplit,
  withBillsAsOne,
} from './splitText'

/**
 * What the cards cost a month in interest, with a bar showing how much of it
 * this paycheck's extra saves. Nothing when no card charges interest.
 */
function CardInterest({ split }: { split: TrackedSplit }) {
  const { money } = useApp()
  const interest = cardInterest(split)
  if (interest.costCents === 0) return null
  const savedPercent = Math.min(100, Math.round((interest.savedCents / interest.costCents) * 100))
  return (
    <span className="split-interest small">
      {cardInterestWords(interest, money)}
      <span className="split-track" aria-hidden="true">
        <span className="split-fill job-debt" style={{ width: `${savedPercent}%` }} />
      </span>
    </span>
  )
}

/** The money the split plans, when checking held some already (or was overdrawn); nothing otherwise. */
function MoneyToPlan({ split }: { split: TrackedSplit }) {
  if (split.carriedCents === 0) return null
  return (
    <span className="small split-money">
      <Money cents={split.paycheckCents} tone="in" /> paycheck{' '}
      {split.carriedCents > 0 ? 'plus' : 'less'} <Money cents={Math.abs(split.carriedCents)} />{' '}
      {carriedLabel(split.carriedCents)}:{' '}
      <b>
        <Money cents={moneyToPlan(split)} />
      </b>{' '}
      to plan
    </span>
  )
}

/** A step's mark: a check once done, an empty ring until then; a limit has none. */
export function StepMark({ line }: { line: TrackedLine }) {
  if (!isStep(line)) return <span className="split-mark split-mark-none" aria-hidden="true" />
  if (!line.done) return <span className="split-mark" aria-hidden="true" />
  return (
    <span className="split-mark split-mark-done" aria-hidden="true">
      <Icon name="check" size={14} />
    </span>
  )
}

/** A bar's color: amber once spending is past its limit, otherwise its job's own. */
const fillTone = (line: TrackedLine): string => (isOver(line) ? 'over' : JOB_OF[line.kind])

/** One line: its mark, name and reason, its amount, and how far it has got. */
function StepRow({ line, days }: { line: TrackedLine; days: number }) {
  const { money, exact, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const over = isOver(line)
  const progress = progressWords(line, { money, exact }, days)
  // A bar only while there is something to fill: spending so far, or a step part way done.
  const bar = isLimit(line) || (!line.done && line.doneCents > 0)
  return (
    <span className={`list-row job-row${line.done ? ' is-done' : ''}`}>
      <StepMark line={line} />
      <span className="grow playbook-row-words">
        <span className="playbook-row-name">{line.label}</span>
        <span className="small muted">{stepReason(line, date)}</span>
        {bar && (
          <span className="split-track" aria-hidden="true">
            <span
              className={`split-fill job-${fillTone(line)}`}
              style={{ width: `${progressPercent(line)}%` }}
            />
          </span>
        )}
        {progress && (
          <span className={`small split-progress${over ? ' is-over' : ''}`}>{progress}</span>
        )}
      </span>
      <b className="num">
        <Money cents={line.amountCents} precision={linePrecision(line)} />
      </b>
    </span>
  )
}

/** The split, step by step, as of today; nothing until there is pay and budgets or a spending history. */
export function PaycheckSplit({
  split: planned,
  daysToSpend: days,
  toSavings,
}: {
  split: TrackedSplit
  /** The days until payday the money is spread over (get_payday_playbook's daysToSpend). */
  daysToSpend: number
  /** What to move into savings, and why when it is $0 (get_payday_playbook's toSavings). */
  toSavings: ToSavings
}) {
  const split = withBillsAsOne(planned)
  const { money, exact, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const steps = stepsDone(split)
  return (
    <Card
      drill={splitDrill(split, { money, exact, date, days })}
      label="Every dollar's job"
      className="stack-sm"
      below={<CardPlanSwitch value={split.cardPlan} />}
    >
      <SectionHead
        icon="check"
        title="Every dollar's job"
        aside={
          steps.of > 0 ? (
            <span className="small muted">
              {steps.done} of {steps.of} steps done
            </span>
          ) : undefined
        }
      />
      <MoneyToPlan split={split} />
      {split.shortCents > 0 && (
        <span className="small split-short">{shortWords(split.shortCents, money)}</span>
      )}
      <CardInterest split={split} />
      <DollarFlow split={split} toSavings={toSavings} />
      <span className="playbook-rows">
        {split.lines.map((line, index) => (
          <StepRow key={`${line.kind}-${index}`} line={line} days={days} />
        ))}
      </span>
      <ToSavingsRow toSavings={toSavings} />
      <span className="small muted playbook-note">
        {CHECKS_OFF} {SUGGESTIONS_ONLY}
      </span>
    </Card>
  )
}
