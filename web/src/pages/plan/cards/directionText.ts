// Plain words for whether the cards are going down (get_card_direction, worked
// out in server/src/domain/cardDirection.ts). Pure, so each wording is tested
// alone.

import type { Output } from '../../../api/client'
import { shortDate } from '../../../lib/format'

export type CardDirection = NonNullable<Output<'get_card_direction'>>
type CardPeriod = CardDirection['periods'][number]
type CardRoom = NonNullable<CardDirection['room']>
type Money = (cents: number) => string

/** Which way an amount owed moved: more owed is up. */
export function wayOf(changeCents: number): 'up' | 'down' | 'level' {
  if (changeCents === 0) return 'level'
  return changeCents > 0 ? 'up' : 'down'
}

/** Whether the cards are going down, in a word, before how far they moved. */
export const ANSWERS = { up: 'No, up', down: 'Yes, down', level: 'No, about the same' } as const

/** What the words on what to do next (roomWords) are titled. */
export const nextTitle = (changeCents: number): string =>
  wayOf(changeCents) === 'down' ? 'Keep it going.' : 'What turns it around:'

/** How far one paycheck moved the cards: charges less payments. */
export const movedCents = ({ chargedCents, paidCents }: CardPeriod): number =>
  chargedCents - paidCents

/** The largest charge or payment, which every bar is drawn against; never zero, so a width always exists. */
export const largestFlow = (periods: CardPeriod[]): number =>
  Math.max(1, ...periods.flatMap((period) => [period.chargedCents, period.paidCents]))

/** An "about" amount, down to the ten below it, so it never promises more room than there is. */
const aboutBelow = (cents: number) => Math.floor(cents / 1_000) * 1_000

/**
 * What to do next, in two short sentences: what the paycheck pays the cards,
 * then how much can go on them before its period ends and they still go down.
 */
export function roomWords(room: CardRoom, locale: string, money: Money): string {
  const until = shortDate(room.until, locale)
  const pays = money(room.paysCents)
  if (room.next) {
    const starts = `Your ${shortDate(room.payday, locale)} paycheck pays them ${pays}.`
    if (room.roomCents <= 0)
      return `${starts} Interest takes all of that, so pay more to bring them down.`
    return `${starts} Put less than about ${money(aboutBelow(room.roomCents))} on them by ${until} and they go down, even after interest.`
  }
  const soFar = `This paycheck pays them ${pays}, and ${money(room.chargedCents)} went on so far.`
  if (room.roomCents <= 0)
    return `${soFar} Pay about ${money(-room.roomCents)} more by ${until} to stop them going up.`
  return `${soFar} Keep new charges under about ${money(aboutBelow(room.roomCents))} until ${until} and they go down.`
}

/** What the payoff date leaves out, said only while the cards are going up. */
export function dateWords(changeCents: number, debtFree: string | null): string | null {
  if (changeCents <= 0 || debtFree === null) return null
  return `The ${debtFree} payoff date only holds once new charges are paid off too.`
}
