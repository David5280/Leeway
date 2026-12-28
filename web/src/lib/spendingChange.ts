// How a category's change is drawn: what buying more or less often did and
// what each purchase costing more or less did, on one scale, falls to the left
// of a line and rises to the right. Pure.

import type { SpendingDriver } from '../../../server/src/domain/spendingDrivers'

/** Under this much a month, spending as a whole is called the same. */
export const SAME_CENTS = 2_000

export interface ChangePart {
  why: 'often' | 'price'
  widthPercent: number
}

const partsOf = ({ oftenCents, priceCents }: SpendingDriver) => [
  { why: 'often' as const, cents: oftenCents },
  { why: 'price' as const, cents: priceCents },
]

/** What reaches one way: up for 1, down for -1. */
const reaching = (driver: SpendingDriver, way: 1 | -1) =>
  partsOf(driver).filter(({ cents }) => way * cents > 0)

/** How far the longest side of any category reaches, for one scale. */
export function reachOf(drivers: SpendingDriver[]): number {
  const side = (driver: SpendingDriver, way: 1 | -1) =>
    reaching(driver, way).reduce((sum, { cents }) => sum + Math.abs(cents), 0)
  return Math.max(...drivers.flatMap((driver) => [side(driver, 1), side(driver, -1)]))
}

/** A category's bars on one side of the line, as shares of the longest side. */
export const changeBars = (driver: SpendingDriver, way: 1 | -1, reach: number): ChangePart[] =>
  reaching(driver, way).map(({ why, cents }) => ({
    why,
    widthPercent: (Math.abs(cents) / reach) * 100,
  }))
