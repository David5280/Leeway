import type { CategoryRow } from '../lib/againstUsual'
import { Money } from './design/Money'

/** How a category compares with its usual, in words. */
export function AgainstUsual({ row: { cents, usualCents, extraCents } }: { row: CategoryRow }) {
  if (usualCents === null) return null
  if (usualCents === 0) return 'Not a usual one'
  if (extraCents > 0) {
    return (
      <>
        <Money cents={extraCents} /> above usual
      </>
    )
  }
  return (
    <>
      <Money cents={usualCents - cents} /> below usual
    </>
  )
}
