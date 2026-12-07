// Plain words for the year ahead by paychecks a month (pay/payYear.ts on the
// server): which months bring a paycheck more than usual, and what that
// extra paycheck can do. Kept apart from the card so it can be tested alone.

import type { PayView } from '../../../api/client'

export type PayYear = NonNullable<PayView['year']>
type Money = (cents: number) => string

/** The months that bring more paychecks than most, in order. */
export const fullerMonths = (year: PayYear): PayYear['months'] =>
  year.months.filter((month) => month.paydays.length > year.usual)

/** The paycheck a fuller month adds, by its count: every two weeks brings a third, every week a fifth. */
const ORDINAL: Record<number, string> = { 3: 'a third', 5: 'a fifth' }

/** "April", a month's whole name. */
const monthName = (iso: string, locale: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { month: 'long', timeZone: 'UTC' })

/**
 * What the year ahead brings, in one or two sentences: "April and October
 * each bring a third paycheck, $2,100 more than most months. ..." Null when
 * no month brings more than usual.
 */
export function payYearWords(year: PayYear, money: Money, locale: string): string | null {
  const fuller = fullerMonths(year)
  if (fuller.length === 0) return null
  const names = new Intl.ListFormat(locale, { type: 'conjunction' }).format(
    fuller.map((month) => monthName(month.month, locale)),
  )
  const each = fuller.length === 1 ? 'brings' : 'each bring'
  const extra = ORDINAL[year.usual + 1] ?? 'one more'
  return `${names} ${each} ${extra} paycheck, ${money(year.paycheckCents)} more than most months. Monthly bills only need the usual ${year.usual}, so it can all go to cards or saving.`
}

/** "Jan", a month's short name, for the strip. */
export const monthShort = (iso: string, locale: string): string =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { month: 'short', timeZone: 'UTC' })
