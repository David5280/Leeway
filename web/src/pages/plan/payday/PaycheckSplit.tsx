// The paycheck split on Payday: every dollar of this paycheck given a job
// (bills as one line, each card, essentials, fun money, saving; each bill
// itself is listed under Spending), drawn as one bar split
// by job, then each step with a checkmark once the banks show it done, and
// the switch for how cards are paid (CardPlanSwitch.tsx). The amounts are
// the ones kept on payday, so they hold still while the owner follows them.
// Essentials and fun money are limits, so they show what is left, and that
// much a day until payday, instead of a checkmark. What the cards cost a
// month in interest sits above the steps. Suggestions only: Leeway never
// moves money.

import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { Icon } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { splitDrill } from '../../../lib/drills/split'
import { dayLabel } from '../../../lib/format'
import { CardPlanSwitch } from './CardPlanSwitch'
import { SUGGESTIONS_ONLY } from './playbookText'
import {
  cardInterest,
  cardInterestWords,
  CHECKS_OFF,
  daysToPayday,
  isLimit,
  isOver,
  isStep,
  JOB_OF,
  JOB_WORDS,
  jobTotals,
  lineReason,
  progressPercent,
  progressWords,
  shortWords,
  stepsDone,
  type TrackedLine,
  type TrackedSplit,
  withBillsAsOne,
} from './splitText'

/** The paycheck as one bar, a segment per job, with a key naming each. */
function JobBar({ split }: { split: TrackedSplit }) {
  const totals = jobTotals(split)
  const whole = totals.reduce((sum, total) => sum + total.cents, 0)
  return (
    <span className="split-jobs">
      {/* The key below says the same in words, so the bar itself stays out of screen readers. */}
      <span className="split-bar" aria-hidden="true">
        {totals.map((total) => (
          <span
            key={total.job}
            className={`split-seg job-${total.job}`}
            style={{ flexGrow: total.cents / whole }}
          />
        ))}
      </span>
      <span className="split-key">
        {totals.map((total) => (
          <span key={total.job} className="split-key-item small">
            <span className={`split-dot job-${total.job}`} aria-hidden="true" />
            {JOB_WORDS[total.job]} <Money cents={total.cents} />
          </span>
        ))}
      </span>
    </span>
  )
}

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

/** A step's mark: a check once done, an empty ring until then; a limit has none. */
function StepMark({ line }: { line: TrackedLine }) {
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
  const { money, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const over = isOver(line)
  const progress = progressWords(line, money, days)
  // A bar only while there is something to fill: spending so far, or a step part way done.
  const bar = isLimit(line) || (!line.done && line.doneCents > 0)
  return (
    <span className={`list-row job-row${line.done ? ' is-done' : ''}`}>
      <StepMark line={line} />
      <span className="grow playbook-row-words">
        <span className="playbook-row-name">{line.label}</span>
        <span className="small muted">{lineReason(line, date, money)}</span>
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
        <Money cents={line.amountCents} />
      </b>
    </span>
  )
}

/** The split, step by step, as of today; nothing until there is pay and budgets or a spending history. */
export function PaycheckSplit({ split: planned, today }: { split: TrackedSplit; today: string }) {
  const split = withBillsAsOne(planned)
  const { money, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const steps = stepsDone(split)
  const days = daysToPayday(split, today)
  return (
    <Card
      drill={splitDrill(split, { money, date, days })}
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
      <JobBar split={split} />
      {split.shortCents > 0 && (
        <span className="small split-short">{shortWords(split.shortCents, money)}</span>
      )}
      <CardInterest split={split} />
      <span className="playbook-rows">
        {split.lines.map((line, index) => (
          <StepRow key={`${line.kind}-${index}`} line={line} days={days} />
        ))}
      </span>
      <span className="small muted playbook-note">
        {CHECKS_OFF} {SUGGESTIONS_ONLY}
      </span>
    </Card>
  )
}
