// Where the savings lead by the age the owner plans to stop, in one sentence,
// with a slider for putting in more that the drawing follows, and what would
// add the most as bars on one scale (lib/whereItLeads.ts).

import { useId, useState } from 'react'
import type { RetirementInput } from '../../../../server/src/domain/retirement/plan'
import { BandChart } from '../../components/charts/BandChart'
import { Money } from '../../components/design/Money'
import { CHANGE_NAMES, RestsOn } from '../../components/WhereItLeads'
import { useApp } from '../../lib/app'
import {
  changesTo,
  leadsTo,
  MORE_STEP_CENTS,
  MOST_MORE_CENTS,
  type Change,
} from '../../lib/whereItLeads'
import { About } from '../About'

export function WhereItLeads({
  facts,
  freedCents,
}: {
  facts: RetirementInput
  /** What the money free once the cards and goals are done could add by then. */
  freedCents: number
}) {
  const { money } = useApp()
  const title = useId()
  const [moreCents, setMore] = useState(0)
  const leads = leadsTo(facts, moreCents)
  // At the age already, there is nothing ahead to try.
  if (!leads || leads.yearsToGo === 0) return null
  const { atAge, band } = leads
  return (
    <section className="hz-leads" aria-labelledby={title}>
      <div>
        <h2 id={title}>Where it leads</h2>
        <p className="hz-leads-said" aria-live="polite">
          At {atAge} your savings could be about{' '}
          <strong className="hz-tone-save">
            <About cents={leads.savingsAtRetirement.mid} />
          </strong>
          , enough for about{' '}
          <strong>
            <About cents={leads.monthlyCents} /> a month
          </strong>
          .
        </p>
        <p>
          <RestsOn leads={leads} moreCents={moreCents} />
        </p>
        <label className="hz-slide">
          <span>
            What if you put in{' '}
            <strong>
              <Money cents={moreCents} />
            </strong>{' '}
            more a month?
          </span>
          <input
            type="range"
            min={0}
            max={MOST_MORE_CENTS}
            step={MORE_STEP_CENTS}
            value={moreCents}
            aria-valuetext={`${money(moreCents)} more a month`}
            onChange={(event) => setMore(Number(event.target.value))}
          />
        </label>
        <Changes changes={changesTo(facts, freedCents)} atAge={atAge} />
      </div>
      <BandChart
        points={band}
        label="Savings by age"
        description={`From ${money(band[0]!.mid)} now to between ${money(band.at(-1)!.low)} and ${money(band.at(-1)!.high)} at ${atAge}.`}
      />
    </section>
  )
}

function Changes({ changes, atAge }: { changes: Change[]; atAge: number }) {
  const most = changes[0]?.addsCents
  if (!most) return null
  return (
    <>
      <h3>What would add the most by {atAge}</h3>
      <ul className="hz-bars hz-moves">
        {changes.map(({ kind, addsCents }) => (
          <li key={kind} className="hz-save">
            <span>{CHANGE_NAMES[kind]}</span>
            <span aria-hidden="true">
              <span className="hz-bar" style={{ width: `${(addsCents / most) * 100}%` }} />
            </span>
            <strong>
              <About cents={addsCents} />
            </strong>
          </li>
        ))}
      </ul>
    </>
  )
}
