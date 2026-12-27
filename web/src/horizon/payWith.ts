// The words for what to pay with, shared by the Debts page and the splurge box. Pure.

import type { Output } from '../api/client'

export type PayWith = Output<'get_pay_with'>

/** The ways to pay that cost no interest: "Everyday card or checking"; null with none. */
export function freeWays({ free, checking }: PayWith): string | null {
  const ways = [...free.map((card) => card.name), ...(checking ? ['checking'] : [])]
  if (ways.length < 2) return ways[0] ?? null
  return `${ways.slice(0, -1).join(', ')} or ${ways.at(-1)}`
}
