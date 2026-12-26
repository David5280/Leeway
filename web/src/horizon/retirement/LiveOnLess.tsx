// "What if I lived on less?": money not spent brings the age closer twice
// over, since more of it is saved now and less is needed later.

import { useId } from 'react'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import type { Stopping } from './stop'

const STEP_CENTS = 2_500
const MOST_CENTS = 150_000
/** Never more than this share of what is lived on: past it nobody could follow. */
const MOST_SHARE = 0.4

export function LiveOnLess({
  planned,
  tried,
  lessCents,
  countsTwice,
  onLess,
}: {
  planned: Stopping
  tried: Stopping
  lessCents: number
  /** What is lived on now is what is wanted later, so less now is less then too. */
  countsTwice: boolean
  onLess: (cents: number) => void
}) {
  const { money } = useApp()
  const label = useId()
  const most = Math.min(MOST_CENTS, planned.needMonthlyCents! * MOST_SHARE)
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
          max={Math.floor(most / STEP_CENTS) * STEP_CENTS}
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
