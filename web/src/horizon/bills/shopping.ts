// How a steady price moved, for "Worth shopping around". Pure.

/** A move this small is the same price: a cent of tax, a fee rounded. */
const SAME_PERCENT = 3

/** The whole percent a price went up, or below 0 down; 0 while it held about still. */
export function percentMoved(beforeCents: number, nowCents: number): number {
  const percent = Math.round(((nowCents - beforeCents) / beforeCents) * 100)
  return Math.abs(percent) < SAME_PERCENT ? 0 : percent
}
