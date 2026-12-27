// A card that gets less today than its next minimum looks like a late payment
// waiting to happen. This says what it still needs, by when, and the paycheck
// that finds it.

import { Fragment } from 'react'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import type { Outcome } from './outcome'

export function MinimumsLeft({ outcome }: { outcome: Outcome }) {
  const { settings } = useApp()
  const day = (date: string) => shortDate(date, settings.locale)
  return outcome.minimums.map(({ accountId, name, leftCents, dueDate, payday, covered }) => (
    <Fragment key={accountId}>
      {' '}
      {name}’s minimum needs <Money cents={leftCents} precision="cents" /> more by {day(dueDate)}.
      Your {day(payday)} paycheck {covered ? 'covers it' : 'can’t cover all of that'}.
    </Fragment>
  ))
}
