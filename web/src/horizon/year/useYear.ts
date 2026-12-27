// What the year page shows, read once: the years there are, the one picked or
// the one to open on, its money, and how it stands beside the year before.

import { useAction } from '../../api/hooks'
import { isoDaysAgo } from '../../lib/dates'
import { useApp } from '../../lib/app'
import { yearBeside, type YearBeside } from './beside'
import { yearOf, yearsKnown, yearToOpen, type YearMoney } from './year'

/** Enough for the year just over and the whole one before it, whatever the month. */
const MONTHS = 36

export interface YearRead {
  years: number[]
  /** Null with no whole month of history yet, or no money moved in it. */
  money: YearMoney | null
  beside: YearBeside | null
}

/** `data` is undefined until everything it rests on is in. */
export function useYear(picked: number | null): { data?: YearRead; error: Error | null } {
  const { settings } = useApp()
  const totals = useAction('get_monthly_totals', { months: MONTHS })
  const categories = useAction('list_categories')
  const error = totals.error ?? categories.error
  if (!totals.data || !categories.data) return { error }
  const years = yearsKnown(totals.data)
  const year = picked ?? yearToOpen(years, isoDaysAgo(0, settings.timeZone))
  if (year === null) return { error, data: { years, money: null, beside: null } }
  const money = yearOf(totals.data, categories.data, year)
  return { error, data: { years, money, beside: yearBeside(totals.data, categories.data, year) } }
}
