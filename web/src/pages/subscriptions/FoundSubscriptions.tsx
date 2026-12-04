// Charges that repeat like a subscription (a steady amount, monthly or
// yearly) but are not tracked yet: how many, the first few by name, and what
// they would add a year, with the way to Bills, where each is tracked in one
// tap. Nothing shows when none are found.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import type { RecurringSeries } from '../../api/client'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { paths } from '../../routes'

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

export function FoundSubscriptions() {
  const found = useAction('find_recurring')
  const like = (found.data ?? []).filter(
    (series) => series.direction === 'out' && series.suggestedKind === 'subscription',
  )
  if (like.length === 0) return null
  const year = like.reduce((sum, series) => sum + yearlyCents(series), 0)
  return (
    <Card static="words" label="Found in your history" className="stack-sm">
      <SectionHead icon="sparkle" title="Found in your history" />
      <p>
        {namesOf(like)} {like.length === 1 ? 'repeats' : 'repeat'} like{' '}
        {like.length === 1 ? 'a subscription' : 'subscriptions'}, about <Money cents={year} /> a
        year, and {like.length === 1 ? "isn't" : "aren't"} tracked yet.
      </p>
      <Link to={paths.bills()} className="btn tap">
        Track in Bills
      </Link>
    </Card>
  )
}
