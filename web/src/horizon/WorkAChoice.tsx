// When work could be a choice, in one line, on Home and Wealth: the very age
// Retirement works out and explains, with the way there.

import { Link } from 'react-router-dom'
import type { CouldStop, Uncounted } from '../../../server/src/domain/retirement/stopping'
import { plural } from '../../../server/src/lib/words'
import { paths } from '../routes'

interface Stopping {
  couldStop: CouldStop
  /** The owner's age this year. */
  age: number
  /** The age on their plan, to say what something tried changes; the plan's own when not given. */
  plannedAge?: number | null
}

interface Props extends Stopping {
  /** Say what is left out, since the true age is likely sooner; for a page that says it nowhere else. */
  sayUncounted?: boolean
}

export function WorkAChoice({ sayUncounted = false, ...stopping }: Props) {
  const { uncounted } = stopping.couldStop
  return (
    <p className="hz-work" aria-live="polite">
      <When {...stopping} />
      {sayUncounted && `, not counting ${uncountedWords(uncounted)}`}.{' '}
      <Link to={paths.retirement()} className="hz-link">
        See what moves it
      </Link>
    </p>
  )
}

const UNCOUNTED: Record<Uncounted, string> = {
  payroll: 'Social Security or what your job saves for you',
  pension_benefit: 'Social Security or your pension',
}

/** What an age or an income leaves out, Social Security always. */
export const uncountedWords = (uncounted: Uncounted | null): string =>
  uncounted ? UNCOUNTED[uncounted] : 'Social Security'

/** The age in the middle case, or with strong markets when only they get there. */
function When({ couldStop: { ages }, age, plannedAge }: Stopping) {
  const { mid, high } = ages
  if (mid === age) return <strong>Work could be a choice already</strong>
  if (mid !== null) {
    const sooner = (plannedAge ?? mid) - mid
    return (
      <>
        Work could be a choice at about <strong>{mid}</strong>
        {sooner > 0 && <span className="hz-tone-save">, {plural(sooner, 'year')} sooner</span>}
      </>
    )
  }
  if (high === null) return 'Your savings wouldn’t make work a choice by 85 yet'
  return (
    <>
      With strong markets, work could be a choice at about <strong>{high}</strong>
    </>
  )
}
