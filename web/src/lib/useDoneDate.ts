// The month something is done, a number of months from today, in words.

import { payoffMonth } from '../../../server/src/domain/payoff'
import { useApp } from './app'
import { monthYear } from './format'

/** "Oct 2027", or that it never gets there at this pace. */
export function useDoneDate(today: string) {
  const { settings } = useApp()
  return (month: number | null) => {
    const date = payoffMonth(today, month)
    return date === null ? 'Not at this pace' : monthYear(date, settings.locale)
  }
}
