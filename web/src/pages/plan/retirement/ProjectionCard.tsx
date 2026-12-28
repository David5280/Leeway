// Where the owner's savings lead: what they could come to and pay a month in
// one sentence, a slider for putting in more that the drawing follows, and
// what would add the most. Under them, whether it covers what they want to
// live on where Leeway can say, and what is not counted yet. The figures are
// the server's own projection, run again here (lib/whereItLeads.ts).

import { useState } from 'react'
import type { BandPoint } from '../../../../../server/src/domain/retirement/projection'
import { middleFigure, range } from '../../../../../server/src/domain/profile/rangeWords'
import { useAction } from '../../../api/hooks'
import { BandChart } from '../../../components/charts/BandChart'
import { Card } from '../../../components/design/Card'
import { KeyFigure } from '../../../components/design/KeyFigure'
import { SectionHead } from '../../../components/design/SectionHead'
import { Progress } from '../../../components/ui'
import { CHANGE_NAMES, RestsOn } from '../../../components/WhereItLeads'
import { roughly } from '../../../horizon/roughly'
import {
  changesTo,
  leadsTo,
  MORE_STEP_CENTS,
  MOST_MORE_CENTS,
  type Change,
} from '../../../lib/whereItLeads'
import type { RetirementView } from './fields'
import { Amount, useMoney } from './money'

type Meter = RetirementView['lens']['meters'][number]

/**
 * One meter: its question, the figure and the sentence under it. Once there is
 * a projection, the savings and income meters always carry a figure.
 */
function MeterTile({ meter }: { meter: Meter }) {
  return (
    <div className="span-6 stack-sm" role="group" aria-label={meter.question}>
      <span className="eyebrow">{meter.question}</span>
      <span className="mid-number num range">{meter.headline}</span>
      <span className="small muted">{meter.detail}</span>
      {meter.parts.length > 0 && (
        <ul className="plain-list small">
          {meter.parts.map((part) => (
            <li key={part.label} className="row-between">
              <span>{part.label}</span>
              <span>
                <Amount cents={part.cents} flow="in" /> / mo
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** The chart of savings by age, described in words for a screen reader. */
function SavingsBand({ band }: { band: BandPoint[] }) {
  const money = useMoney()
  const first = band[0]!
  const last = band.at(-1)!
  // The middle case is named only when the ends differ, so one figure is never said twice.
  const middle = middleFigure(last, money)
  const inMiddle = middle === null ? '' : `, ${middle} in the middle case`
  const description = `Savings at ${first.age}: ${money(first.mid)}. At ${last.age}: ${range(last, money)}${inMiddle}.`
  return (
    <div className="stack-sm">
      <BandChart points={band} label="Savings by age" description={description} />
      {/* A key to the drawing, which shows a range rather than one promised line. */}
      <p className="small muted">Shaded: weak markets to strong ones. Line: the middle.</p>
    </div>
  )
}

/** What the owner could put in, tried on a slider: the words and the drawing follow. */
function PutInMore({ cents, onMore }: { cents: number; onMore: (cents: number) => void }) {
  const money = useMoney()
  return (
    <label className="stack-sm">
      <span>
        What if you put in{' '}
        <b>
          <Amount cents={cents} />
        </b>{' '}
        more a month?
      </span>
      <input
        type="range"
        className="plan-share"
        min={0}
        max={MOST_MORE_CENTS}
        step={MORE_STEP_CENTS}
        value={cents}
        aria-valuetext={`${money(cents)} more a month`}
        onChange={(event) => onMore(Number(event.target.value))}
      />
    </label>
  )
}

/** What each change would add by then, the biggest first. */
function Changes({ changes, atAge }: { changes: Change[]; atAge: number }) {
  if (changes.length === 0) return null
  return (
    <div>
      <h3 className="eyebrow">What would add the most by {atAge}</h3>
      <ul className="plain-list">
        {changes.map(({ kind, addsCents }) => (
          <li key={kind} className="list-row">
            <span className="grow">{CHANGE_NAMES[kind]}</span>
            <b>
              <Amount cents={roughly(addsCents)} flow="in" />
            </b>
          </li>
        ))}
      </ul>
    </div>
  )
}

/** What is left out of all this, each with the one place that adds it. Said small, as it only makes the answer better. */
function LeftOut({ plan }: { plan: RetirementView['plan'] }) {
  return (
    <p className="small muted">
      Not counted yet: Social Security
      {plan.projection!.payrollUnknown && (
        <>
          , <a href="#pensions">a pension from your job</a> and{' '}
          <a href="#paystub">what comes out of your pay</a>
        </>
      )}
      . Each would add to this.
    </p>
  )
}

/** Whether it covers what the owner wants to live on, where Leeway can say; a pension's part in it always. */
function Covers({ view: { lens, plan } }: { view: RetirementView }) {
  const { answer } = lens
  const income = lens.meters.find((meter) => meter.id === 'retirement_income')
  if (plan.projection!.payrollUnknown) return null
  return (
    <>
      <span className="eyebrow">{lens.question}</span>
      {answer.headline && <span className="mid-number num range">{answer.headline}</span>}
      <p className={answer.headline ? 'small' : ''}>{answer.detail}</p>
      {answer.progress && (
        <Progress
          aria-label="Share of the income you want"
          percent={(answer.progress.value / answer.progress.target) * 100}
          color={answer.tone === 'good' ? 'var(--good)' : 'var(--place-mark)'}
        />
      )}
      {income && <MeterTile meter={income} />}
      {lens.insight && <p className="notice">{lens.insight.text}</p>}
    </>
  )
}

export function ProjectionCard({ view }: { view: RetirementView }) {
  const { lens, plan } = view
  const [moreCents, setMore] = useState(0)
  const freed = useAction('get_horizon').data?.later?.addedBand.mid ?? 0
  const leads = leadsTo(plan.facts, moreCents)
  if (!leads) {
    return (
      <Card static="words" label="Retirement projection" className="stack">
        <span className="eyebrow">{lens.question}</span>
        {lens.answer.headline && (
          <span className="mid-number num range">{lens.answer.headline}</span>
        )}
        <p>{lens.answer.detail}</p>
        <p className="small muted">{plan.note}</p>
      </Card>
    )
  }
  return (
    <Card static="chart" label="Retirement projection" className="stack">
      <SectionHead icon="sunrise" title="Where it leads" />
      <KeyFigure
        label={leads.yearsToGo > 0 ? `Your savings at ${leads.atAge}, about` : 'Your savings now'}
        cents={roughly(leads.savingsAtRetirement.mid)}
        caption={
          <>
            That pays about{' '}
            <b>
              <Amount cents={roughly(leads.monthlyCents)} /> a month
            </b>
            , drawing {plan.assumptions.withdrawalPercent}% a year.
          </>
        }
      />
      {leads.yearsToGo > 0 && (
        <>
          <p className="small" aria-live="polite">
            <RestsOn leads={leads} moreCents={moreCents} />
          </p>
          <PutInMore cents={moreCents} onMore={setMore} />
          <SavingsBand band={leads.band} />
        </>
      )}
      <Changes changes={changesTo(plan.facts, freed)} atAge={leads.atAge} />
      <Covers view={view} />
      <LeftOut plan={plan} />
      <p className="small muted">{plan.note}</p>
    </Card>
  )
}
