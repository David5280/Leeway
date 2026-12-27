// Money as integer cents: converting bank amounts, formatting for agents, and the middle of a set.

/**
 * Converts a decimal amount from a bank API (e.g. 12.34) to integer cents.
 * Math.round fixes float artifacts like 0.1 + 0.2 = 0.30000000000000004.
 */
export function toCents(amount: number): number {
  return Math.round(amount * 100)
}

export function toCentsOrNull(amount: number | null | undefined): number | null {
  return amount === null || amount === undefined ? null : toCents(amount)
}

/** "$1,234.56" style formatting for agent-facing text. Whole dollars drop the cents. */
export function formatCents(cents: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: Number.isInteger(cents / 100) ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(cents / 100)
}

/** "$1,235": whole units, rounded, for a summary meant to be read at a glance. */
export function formatWholeCents(cents: number, currency = 'USD', locale = 'en-US'): string {
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(Math.round(cents / 100))
}

/** The amounts added up. */
export const sum = (cents: number[]): number => cents.reduce((all, one) => all + one, 0)

/** The middle amount, rounded; the average of the two middles for an even count. */
export function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2
    ? sorted[middle]!
    : Math.round((sorted[middle - 1]! + sorted[middle]!) / 2)
}
