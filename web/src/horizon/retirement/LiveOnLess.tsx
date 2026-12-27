// "What if I lived on less?": money not spent brings the age closer twice
// over, since more of it is saved now and less is needed later.

import { paysAt } from '../../../../server/src/domain/retirement/stopping'
import { useId } from 'react'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { About } from '../About'
import { Tries } from '../Tries'
import type { Stopping, triesOf } from './stop'

const STEP_CENTS = 2_500

export function LiveOnLess({
  planned,
  plannedAge,
  tried,
  tries,
  mostCents,
  lessCents,
  countsTwice,
  onLess,
}: {
  planned: Stopping
  /** The age in the owner's plan, or their own once past it. */
  plannedAge: number
  tried: Stopping
  tries: ReturnType<typeof triesOf>
  mostCents: number
  lessCents: number
  /** What is lived on now is what is wanted later, so less now is less then too. */
  countsTwice: boolean
  onLess: (cents: number) => void
}) {
  const { money } = useApp()
  const label = useId()
  return (
    <section className="hz-wide hz-live-less" aria-labelledby={label}>
      <h2 id={label}>What if you lived on less?</h2>
      <label>
        Spend{' '}
        <strong>
          <Money cents={lessCents} />
        </strong>{' '}
        less a month
        <input
          type="range"
          min={0}
          max={mostCents}
          step={STEP_CENTS}
          value={lessCents}
          aria-valuetext={`${money(lessCents)} less a month`}
          onChange={(event) => onLess(Number(event.target.value))}
        />
      </label>
      <p aria-live="polite">
        {lessCents > 0 && (
          <>
            <Sooner before={planned.ages.mid} after={tried.ages.mid} />{' '}
          </>
        )}
        {countsTwice
          ? 'It counts twice: more is saved now, and less is needed later.'
          : 'Your plan puts it to your cards and goals first, then to savings.'}
      </p>
      <Tries
        label="What living on less would do"
        way="less"
        tries={tries.map(({ lessCents: cents, stopping }) => ({
          cents,
          leadsTo: <LeadsTo stopping={stopping} plannedAge={plannedAge} />,
        }))}
        picked={lessCents}
        onPick={onLess}
      />
    </section>
  )
}

function Sooner({ before, after }: { before: number | null; after: number | null }) {
  if (after === null) return <>That alone doesn’t change the age yet.</>
  if (before === null) {
    return (
      <>
        That could make work a choice at about <strong className="hz-tone-save">{after}</strong>.
      </>
    )
  }
  const sooner = before - after
  if (sooner <= 0) return <>That brings it closer, by less than a year.</>
  return (
    <>
      Work could be a choice at about {after},{' '}
      <strong className="hz-tone-save">{plural(sooner, 'year')} sooner</strong>.
    </>
  )
}

/** What an amount tried leads to: an age, or while none is in sight, what the planned one would pay. */
function LeadsTo({ stopping, plannedAge }: { stopping: Stopping; plannedAge: number }) {
  if (stopping.ages.mid !== null) return <>Work a choice at {stopping.ages.mid}</>
  const planned = stopping.years.find(({ age }) => age === plannedAge)!
  return (
    <>
      About <About cents={paysAt(planned)} /> a month at {plannedAge}
    </>
  )
}
