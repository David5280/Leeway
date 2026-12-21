// Which paycheck pays which bill: the six weeks ahead (get_forecast) cut at
// each payday, so every bill falls to the paycheck that lands before it.
// Bills paid from checking and card payments come from the weeks; bills
// charged to a card come from onCards, since they leave checking only as
// that card's payment. Pure, so the grouping is tested alone; PaycheckBills.tsx
// draws it.

import type { Forecast } from '../../api/client'
import { addDays, type IsoDate } from '../../lib/dates'

/** One thing due: a bill or card payment from checking, or a bill riding on a card. */
export interface DueItem {
  key: string
  date: IsoDate
  name: string
  amountCents: number
  /** The card it rides on; null for what leaves checking. */
  cardName: string | null
}

/** The bills one paycheck covers: from its payday to the day before the next. */
export interface PaycheckWindow {
  /** The payday that starts it; null for the days before the first payday, paid from checking now. */
  payday: IsoDate | null
  start: IsoDate
  end: IsoDate
  items: DueItem[]
  /** What leaves checking in it: bills paid from cash and card payments. */
  fromCheckingCents: number
  /** What is charged to cards in it, paid when each card is. */
  onCardsCents: number
}

/** Every bill and card payment due in the weeks ahead, soonest first; overdue ones dated today. */
export function dueItems(forecast: Pick<Forecast, 'today' | 'weeks' | 'onCards'>): DueItem[] {
  const fromChecking = forecast.weeks.flatMap((week) =>
    week.items.flatMap((item) =>
      item.type === 'bill'
        ? [{ name: item.name, date: item.date, amountCents: item.amountCents, cardName: null }]
        : [],
    ),
  )
  const onCards = forecast.onCards.map((bill) => ({
    name: bill.name,
    date: bill.date,
    amountCents: bill.amountCents,
    cardName: bill.cardName,
  }))
  return [...fromChecking, ...onCards]
    .map((item, index) => ({
      ...item,
      key: `${item.date}-${item.name}-${index}`,
      // Overdue is still to pay, so it counts from today.
      date: item.date < forecast.today ? forecast.today : item.date,
    }))
    .sort((a, b) => a.date.localeCompare(b.date) || b.amountCents - a.amountCents)
}

/** The paydays in the weeks ahead, soonest first. */
export function paydaysIn(forecast: Pick<Forecast, 'weeks'>): IsoDate[] {
  return forecast.weeks.flatMap((week) =>
    week.items.flatMap((item) => (item.type === 'payday' ? [item.date] : [])),
  )
}

/**
 * The weeks ahead cut at each payday: what is due before the first payday
 * (when it is not today), then each paycheck's share up to the next payday,
 * the last running to the end of the weeks. A window with nothing due stays,
 * so a paycheck with no bills shows as free.
 */
export function paycheckWindows(
  forecast: Pick<Forecast, 'today' | 'weeks' | 'onCards'>,
): PaycheckWindow[] {
  const items = dueItems(forecast)
  const paydays = paydaysIn(forecast)
  const last = forecast.weeks.at(-1)?.end ?? forecast.today
  const starts: (IsoDate | null)[] = paydays[0] === forecast.today ? [] : [null]
  const windows = [...starts, ...paydays].map((payday, index, all) => {
    const start = payday ?? forecast.today
    const next = all[index + 1]
    const end = next ? addDays(next, -1) : last
    const inside = items.filter((item) => item.date >= start && item.date <= end)
    const sum = (onCard: boolean) =>
      inside
        .filter((item) => (item.cardName !== null) === onCard)
        .reduce((total, item) => total + item.amountCents, 0)
    return {
      payday,
      start,
      end,
      items: inside,
      fromCheckingCents: sum(false),
      onCardsCents: sum(true),
    }
  })
  // The days before the first payday matter only when something is due in them.
  return windows.filter((window) => window.payday !== null || window.items.length > 0)
}
