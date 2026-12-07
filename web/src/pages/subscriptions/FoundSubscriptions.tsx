// Charges that repeat like a subscription (a steady amount, monthly or
// yearly) but are not tracked yet: the first few by name and what they would
// add a year, then each one to track in one tap right here (FoundCharges).
// Nothing shows when none are found.

import type { RecurringSeries } from '../../api/client'
import { Money } from '../../components/design/Money'
import { FoundCharges } from '../plan/FoundCharges'

/** How many are named; the rest are counted. */
const NAMED = 3

/** What a series costs a year, from its typical amount and how often it comes. */
function yearlyCents(series: RecurringSeries): number {
  return series.typicalAmountCents * (series.cadence === 'year' ? 1 : 12)
}

/** The first few names, then how many more: "Hulu, Spotify, iCloud and 2 more". */
export function namesOf(found: RecurringSeries[]): string {
  const names = found.slice(0, NAMED).map((series) => series.name)
  const more = found.length - names.length
  if (more > 0) return `${names.join(', ')} and ${more} more`
  if (names.length === 1) return names[0]!
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`
}

/** "Hulu and iCloud repeat like subscriptions, about $132 a year, and aren't tracked yet." */
function Lead({ like }: { like: RecurringSeries[] }) {
  const year = like.reduce((sum, series) => sum + yearlyCents(series), 0)
  const one = like.length === 1
  return (
    <p>
      {namesOf(like)} {one ? 'repeats' : 'repeat'} like {one ? 'a subscription' : 'subscriptions'},
      about <Money cents={year} /> a year, and {one ? "isn't" : "aren't"} tracked yet.
    </p>
  )
}

export function FoundSubscriptions() {
  return <FoundCharges only="subscription" lead={(like) => <Lead like={like} />} />
}
