// How far a little spending moves the date the usual pace clears the debt, so
// a date that jumps from one day to the next is no surprise. One wording for
// both looks; it is built to stand inside a line of text.

import { SWING_CENTS, type Swing } from '../../../server/src/domain/horizon/swing'
import { Money } from './design/Money'

interface Props {
  /** The date a little less spending and a little more would give; null when it hardly moves. */
  swing: Swing | null
  /** The month the usual pace gives. */
  usualMonth: number | null
  /** A month from now, said as a date. */
  doneDate: (month: number | null) => string
}

export function SwingWords({ swing, usualMonth, doneDate }: Props) {
  if (!swing) return null
  const { spendingLess, spendingMore } = swing
  const by = <Money cents={SWING_CENTS} />
  const withMore =
    spendingMore === null ? (
      <strong>it is never paid off</strong>
    ) : (
      <>
        it is <strong>{doneDate(spendingMore)}</strong>
      </>
    )
  // The minimums can set the date alone: then less spending changes nothing.
  if (spendingLess === usualMonth) {
    return (
      <>
        Spending {by} a month more means {withMore}.{' '}
      </>
    )
  }
  return (
    <>
      Spending {by} a month less makes it <strong>{doneDate(spendingLess)}</strong>, and {by} more
      means {withMore}.{' '}
    </>
  )
}
