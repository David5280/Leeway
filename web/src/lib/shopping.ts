// What "Worth shopping around" says of a steady price: how it moved, and what
// of the owner's own can be behind a rise. The bank shows the price and never
// why, so every screen that names a rise allows for it. Pure.

import type { Output } from '../api/client'

export type ShopCost = Output<'get_shop_around'>[number]

/** A move this small is the same price: a cent of tax, a fee rounded. */
const SAME_PERCENT = 3

/** The whole percent a price went up, or below 0 down; 0 while it held about still. */
export function percentMoved(beforeCents: number, nowCents: number): number {
  const percent = Math.round(((nowCents - beforeCents) / beforeCents) * 100)
  return Math.abs(percent) < SAME_PERCENT ? 0 : percent
}

const CHANGES: Record<ShopCost['kind'], string> = {
  insurance: 'a different car or more cover',
  internet: 'a faster plan',
  phone: 'another line or a new phone',
}

export const ownChangeText = (kind: keyof typeof CHANGES): string =>
  `Part of that can be a change you made, like ${CHANGES[kind]}.`
