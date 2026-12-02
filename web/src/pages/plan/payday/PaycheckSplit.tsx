// The paycheck split on Payday: every dollar of this paycheck given a job
// (bills, cards and loans, usual spending, saving), drawn as one bar
// split by job, then each step with a checkmark once the banks show it done.
// The amounts are the ones kept on payday, so they hold still while the
// owner follows them. Everyday spending is a limit, so it shows spending so
// far against it instead of a checkmark. Suggestions only: Leeway never
// moves money.

import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { Icon } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { splitDrill } from '../../../lib/drills/split'
import { dayLabel } from '../../../lib/format'
import { SUGGESTIONS_ONLY } from './playbookText'
import {
  CHECKS_OFF,
  isOver,
  isStep,
  JOB_OF,
  JOB_WORDS,
  jobTotals,
  lineName,
  lineReason,
  progressPercent,
  progressWords,
  shortWords,
  stepsDone,
  type TrackedLine,
  type TrackedSplit,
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

/** A step's mark: a check once done, an empty ring until then; everyday spending has none. */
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
function StepRow({ line }: { line: TrackedLine }) {
  const { money, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const over = isOver(line)
  // A bar only while there is something to fill: spending so far, or a step part way done.
  const bar = line.kind === 'everyday' || (!line.done && line.doneCents > 0)
  return (
    <span className={`list-row split-row${line.done ? ' is-done' : ''}`}>
      <StepMark line={line} />
      <span className="grow playbook-row-words">
        <span className="playbook-row-name">{lineName(line)}</span>
        <span className="small muted">{lineReason(line, date)}</span>
        {bar && (
          <span className="split-track" aria-hidden="true">
            <span
              className={`split-fill job-${fillTone(line)}`}
              style={{ width: `${progressPercent(line)}%` }}
            />
          </span>
        )}
        <span className={`small split-progress${over ? ' is-over' : ''}`}>
          {progressWords(line, money)}
        </span>
      </span>
      <b className="num">
        <Money cents={line.amountCents} />
      </b>
    </span>
  )
}

/** The split, step by step; nothing until there is pay and a spending history to split by. */
export function PaycheckSplit({ split }: { split: TrackedSplit }) {
  const { money, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const steps = stepsDone(split)
  return (
    <Card drill={splitDrill(split, money, date)} label="Every dollar's job" className="stack-sm">
      <SectionHead
        icon="check"
        title="Every dollar's job"
        aside={
          steps.of > 0 ? (
            <span className="small muted">
              {steps.done} of {steps.of} done
            </span>
          ) : undefined
        }
      />
      <JobBar split={split} />
      {split.shortCents > 0 && (
        <span className="small split-short">{shortWords(split.shortCents, money)}</span>
      )}
      <span className="playbook-rows">
        {split.lines.map((line, index) => (
          <StepRow key={`${line.kind}-${index}`} line={line} />
        ))}
      </span>
      <span className="small muted playbook-note">
        {CHECKS_OFF} {SUGGESTIONS_ONLY}
      </span>
    </Card>
  )
}
