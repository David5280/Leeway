// How an amount years away is rounded: one to the dollar would claim to know
// more than anyone can. Pure.

/** To the nearest $10,000 from $1,000,000 up, $1,000 from $100,000 up, $100 from $10,000 up, and $10 below that. */
export function roughly(cents: number): number {
  const size = Math.abs(cents)
  if (size >= 100_000_000) return Math.round(cents / 1_000_000) * 1_000_000
  if (size >= 10_000_000) return Math.round(cents / 100_000) * 100_000
  if (size >= 1_000_000) return Math.round(cents / 10_000) * 10_000
  return Math.round(cents / 1_000) * 1_000
}
