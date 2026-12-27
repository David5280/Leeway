// What the drawing of the next year of paychecks (PaycheckYear.tsx) says and
// marks, from get_paycheck_year alone. Pure.

import type { Output } from '../../api/client'

export type PaycheckYearData = NonNullable<Output<'get_paycheck_year'>['year']>
export type YearPaycheck = PaycheckYearData['paychecks'][number]
export type YearBill = YearPaycheck['bills'][number]

/** Paychecks near enough to wait for, about a season of them. */
export const NEAR = 6

const sumOf = (kept: PaycheckYearData['kept']) => kept.reduce((sum, one) => sum + one.cents, 0)

/** The paycheck to wait for with something big: of the near ones, the first with the most left once it helps the others; null when none has anything. */
export function roomiest({
  paychecks,
  kept,
}: PaycheckYearData): { payday: string; cents: number } | null {
  const near = paychecks.slice(0, NEAR).map(({ payday, freeCents }) => ({
    payday,
    cents: freeCents - sumOf(kept.filter((one) => one.from === payday)),
  }))
  const most = Math.max(...near.map((one) => one.cents))
  return most > 0 ? near.find((one) => one.cents === most)! : null
}

/** The yearly costs in it that nothing is saved for yet, soonest first, each whole though several paychecks share it. */
export function expectedCosts({ paychecks }: PaycheckYearData): YearBill[] {
  const costs = new Map<string, YearBill>()
  for (const part of paychecks.flatMap((one) => one.bills).filter((bill) => bill.expected)) {
    const cost = costs.get(part.name)
    costs.set(part.name, {
      ...(cost ?? part),
      amountCents: (cost?.amountCents ?? 0) + part.amountCents,
    })
  }
  return [...costs.values()]
}

/** Where each month begins: the place of its first paycheck. */
export const monthStarts = (paychecks: YearPaycheck[]): number[] =>
  paychecks.flatMap(({ payday }, index) =>
    payday.slice(0, 7) === paychecks[index - 1]?.payday.slice(0, 7) ? [] : [index],
  )

/** What one paycheck keeps for later ones, what earlier ones keep for it, and what nothing covers. */
export function helpOf({ kept }: PaycheckYearData, { payday, freeCents }: YearPaycheck) {
  const helpedCents = sumOf(kept.filter((one) => one.payday === payday))
  return {
    keepsCents: sumOf(kept.filter((one) => one.from === payday)),
    helpedCents,
    missingCents: Math.max(0, -freeCents - helpedCents),
  }
}
