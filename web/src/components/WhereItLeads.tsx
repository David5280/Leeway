// The words both looks say about where savings lead: what it rests on, how far
// markets could move it, and each change that would add to it.

import type { ReactNode } from 'react'
import { MORE_CENTS, YEARS_LATER, type Change, type Leads } from '../lib/whereItLeads'
import { About } from '../horizon/About'
import { Money } from './design/Money'

/** What that rests on, and what weak or strong markets would make of it. */
export function RestsOn({ leads, moreCents }: { leads: Leads; moreCents: number }) {
  const { contribution, savingsAtRetirement: at, addsCents } = leads
  return (
    <>
      <Going cents={contribution.monthlyCents + moreCents} />{' '}
      {moreCents > 0 && (
        <>
          The extra adds about{' '}
          <b>
            <About cents={addsCents} />
          </b>
          .{' '}
        </>
      )}
      {at.low !== at.high && (
        <>
          Weak markets could leave about <About cents={at.low} />, and strong ones{' '}
          <About cents={at.high} />.{' '}
        </>
      )}
      All of it is in today’s dollars.
    </>
  )
}

const Going = ({ cents }: { cents: number }) =>
  cents === 0 ? (
    <>That is with nothing more put in.</>
  ) : (
    <>
      That is with <Money cents={cents} /> a month going in.
    </>
  )

/** Each change in a few words. */
export const CHANGE_NAMES: Record<Change['kind'], ReactNode> = {
  freed: 'Investing what is free once your cards and goals are done',
  more: (
    <>
      Putting in <Money cents={MORE_CENTS} /> more a month
    </>
  ),
  later: `Stopping ${YEARS_LATER} years later`,
}
