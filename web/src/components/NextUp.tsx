// Once nothing is left to send before payday, what comes next: what the next
// paycheck can put toward the debt that costs most and what that is worth, or
// how far it falls short of its own bills, and what leaving money unspent
// until then does. Home says it in the current look and the new one.

import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import type { NextPaycheck } from '../lib/nextPaycheck'
import { Money } from './design/Money'

/** What the worth of leaving money unspent is told on: $100, in cents. */
const EACH_CENTS = 10_000

export function NextUp({ next }: { next: NextPaycheck }) {
  const { settings } = useApp()
  const payday = shortDate(next.payday, settings.locale)
  const about = (
    <strong>
      <Money cents={next.cents} />
    </strong>
  )
  if (next.kind === 'short') {
    return (
      <>
        Your {payday} paycheck runs about {about} short of its own bills and spending, so keep that
        much unspent until then.
      </>
    )
  }
  const aYear = (of: number) => <Money cents={(of * next.percent) / 100} />
  return (
    <>
      Your {payday} paycheck can send about {about} to {next.name}, which saves {aYear(next.cents)}{' '}
      a year. Every <Money cents={EACH_CENTS} /> you don’t spend before then can go there too, and
      saves {aYear(EACH_CENTS)} a year.
    </>
  )
}
