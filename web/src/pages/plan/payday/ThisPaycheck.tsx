// This paycheck, Payday's lead between close-outs: where the owner stands
// with the paycheck right now. It leads with what can be spent until payday
// (spendable, the figure Home leads with) and a line that changes as the pay
// period moves (thisPaycheckText.ts). Under it, the paycheck as one bar, a
// segment per job, each filled as far as the banks show it done: bills paid,
// cards paid, money saved, money spent. The card's drill-down opens the math
// of the paycheck: pay less bills and set-asides. Without pay or a split the
// card keeps its plain form: that math as rows (PlanRows.tsx).

import type { Playbook } from '../../../api/client'
import { Card } from '../../../components/design/Card'
import { KeyFigure } from '../../../components/design/KeyFigure'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import { useApp } from '../../../lib/app'
import { planDrill } from '../../../lib/drills/playbook'
import { dayLabel, shortDate } from '../../../lib/format'
import { PlanRows } from './PlanRows'
import { leftoverLabel } from './playbookText'
import { jobPrecision, type TrackedSplit } from './splitText'
import {
  captionWords,
  FIGURE_LABEL,
  fillPercent,
  isOverspent,
  JOB_LABEL,
  jobState,
  momentOf,
  PAST_LABEL,
  pastWords,
  type PaycheckJob,
} from './thisPaycheckText'

/** A job's color, in the bar and its key alike: amber once spending is past its limit. */
const toneOf = (job: PaycheckJob) => (isOverspent(job) ? 'over' : job.kind)

/** The paycheck as one bar: a segment per job, as wide as its share, filled as far as it is done. */
export function PaycheckBar({ jobs }: { jobs: readonly PaycheckJob[] }) {
  const { money, exact } = useApp()
  return (
    <span className="pay-jobs">
      {/* The key below says the same in words, so the bar stays out of screen readers. */}
      <span className="pay-bar" aria-hidden="true">
        {jobs.map((job) => (
          <span
            key={job.kind}
            className={`pay-seg job-${toneOf(job)}`}
            style={{ flexGrow: job.cents }}
          >
            <span className="pay-fill" style={{ width: `${fillPercent(job)}%` }} />
          </span>
        ))}
      </span>
      <span className="pay-key" role="list" aria-label="Where this paycheck goes">
        {jobs.map((job) => (
          <span key={job.kind} className="pay-key-item small" role="listitem">
            <span className={`split-dot job-${toneOf(job)}`} aria-hidden="true" />
            <span>
              {JOB_LABEL[job.kind]} <Money cents={job.cents} precision={jobPrecision(job.kind)} />
            </span>
            <span className="muted">{jobState(job, { money, exact })}</span>
          </span>
        ))}
      </span>
    </span>
  )
}

/** Next payday, and between paydays how the last pay period ended. */
function Footer({ playbook }: { playbook: Playbook }) {
  const { settings } = useApp()
  const { closeOut } = playbook
  // On payday the close-out has its own card above, so it is not repeated here.
  const last = closeOut && !playbook.justPaid ? closeOut : null
  return (
    <span className="small muted pay-footer">
      Next paycheck {dayLabel(playbook.plan.nextPayday, settings.locale)}
      {last && (
        <>
          {' · '}Last pay period: {leftoverLabel(last).toLowerCase()}{' '}
          <Money cents={Math.abs(last.leftoverCents)} />
        </>
      )}
    </span>
  )
}

/** The card with pay and a split: the figure for this moment, the bar, the footer. */
function WhereYouStand({ playbook, split }: { playbook: Playbook; split: TrackedSplit }) {
  const { money, settings } = useApp()
  const { plan } = playbook
  const daysLeft = playbook.daysToSpend
  const moment = momentOf(playbook.justPaid, daysLeft)
  const caption = captionWords(
    {
      moment,
      jobs: playbook.jobs,
      perDayCents: plan.safePerDayCents,
      daysLeft,
      period: { start: split.periodStart, nextPayday: split.nextPayday },
      today: playbook.today,
      payday: dayLabel(plan.nextPayday, settings.locale),
    },
    money,
  )
  const past = plan.safeToSpendCents < 0
  return (
    <>
      {past ? (
        <KeyFigure
          label={PAST_LABEL}
          cents={-plan.safeToSpendCents}
          tone="problem"
          caption={pastWords(daysLeft, dayLabel(plan.nextPayday, settings.locale))}
        />
      ) : (
        <KeyFigure label={FIGURE_LABEL[moment]} cents={plan.safeToSpendCents} caption={caption} />
      )}
      <PaycheckBar jobs={playbook.jobs} />
      <Footer playbook={playbook} />
    </>
  )
}

/** Before pay or a split is known: the plain figure and the paycheck's math as rows. */
function PlainPlan({ playbook }: { playbook: Playbook }) {
  const { settings } = useApp()
  const { plan } = playbook
  const payday = <b>{shortDate(plan.nextPayday, settings.locale)}</b>
  const figure =
    plan.paycheckCents === null || plan.everydayCents === null ? (
      <KeyFigure
        label="Safe to spend now"
        cents={plan.safeToSpendCents}
        caption={<>Add your pay to see what each paycheck leaves before {payday}.</>}
      />
    ) : (
      <KeyFigure
        label="Left for everyday spending"
        cents={plan.everydayCents}
        tone={plan.everydayCents < 0 ? 'warn' : 'neutral'}
        caption={<>From this paycheck, until payday {payday}.</>}
      />
    )
  return (
    <>
      {figure}
      <PlanRows plan={plan} estimate={playbook.paydayEstimate} />
    </>
  )
}

/** This paycheck: where the owner stands with it today, or its plain plan before there is one. */
export function ThisPaycheck({ playbook }: { playbook: Playbook }) {
  const { settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const { split } = playbook
  return (
    <Card drill={planDrill(playbook.plan, date)} label="This paycheck" className="stack-sm">
      {/* No payday aside: the card already names it, and on a phone it crowds the title. */}
      <SectionHead icon="sunrise" title="This paycheck" />
      {split && playbook.plan.paycheckCents !== null ? (
        <WhereYouStand playbook={playbook} split={split} />
      ) : (
        <PlainPlan playbook={playbook} />
      )}
    </Card>
  )
}
