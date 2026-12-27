// The snapshot's lines about today's plan for the money: the cash in checking
// that pays for it, and each card and loan by its name, with what it is owed,
// what it gets and why. The names are here so a question like "why so much to
// my travel card?" is never taken for a shop's charge, and the rest so its
// answer needs no other tool. Pure.

import type { Horizon } from '../domain/horizon/read.js'
import { shareOut } from '../domain/horizon/share.js'
import type { SplitDebt } from '../domain/playbook/split.js'
import { rateWords } from '../domain/playbook/splitCards.js'
import { shortDate } from '../lib/words.js'
import type { LineFormat } from './snapshotLines.js'

/** The parts of the Horizon these lines read. */
export type TodayParts = Pick<Horizon, 'now' | 'payday' | 'paychecks' | 'ahead'>

/** Where the cash in checking goes; null when it is not known. */
export function cashLine(
  { now, payday }: TodayParts,
  { money, locale }: LineFormat,
): string | null {
  if (!now.cashKnown) return null
  const payDate = shortDate(payday.nextPayday, locale)
  const inChecking = `Today's plan uses all ${money(now.cashCents)} in checking, not only the last paycheck`
  if (now.shortCents > 0) {
    return `${inChecking}: it is ${money(now.shortCents)} short of what is due and needed before ${payDate}.`
  }
  const { toCardsCents, toSavingsCents, funCents, unplannedCents } = shareOut(now, {
    toCardsCents: null,
    splurgeCents: 0,
  })
  const parts: [number, string][] = [
    [now.keptCents, `stays for bills, essentials and new card charges until ${payDate}`],
    [toCardsCents, 'goes to cards and loans'],
    [toSavingsCents, 'goes to savings'],
    [funCents, 'is for fun'],
    [unplannedCents, 'has no job'],
  ]
  const words = parts.filter(([cents]) => cents > 0).map(([cents, use]) => `${money(cents)} ${use}`)
  return `${inChecking}: ${words.join(', ')}.`
}

/** What a card or loan owes, and what that costs. */
function owedWords(debt: SplitDebt, { money, locale }: LineFormat): string {
  const { statementCents, paydownCents, minimumCents, laterCents = 0, aprBps, dueDate } = debt
  const due = dueDate ? ` due ${shortDate(dueDate, locale)}` : ''
  const owes = debt.startsCharging
    ? `${money(statementCents)} of its statement${due}, free of interest until then`
    : `${money(Math.max(paydownCents, statementCents))} owed`
  const words = [
    aprBps === null ? 'rate not known' : rateWords(aprBps),
    owes,
    ...(minimumCents > 0
      ? [`minimum ${money(minimumCents)}${debt.startsCharging ? '' : due}`]
      : []),
    ...(laterCents > 0 ? [`${money(laterCents)} more on a 0% payment plan, not due yet`] : []),
  ]
  return words.join(', ')
}

/** Why a statement free of interest is worth more than its rate says, which a look at two rates misses. */
export const STATEMENT_STAKES =
  'If any of a statement free of interest is unpaid after its due date, what is left is charged interest, and so is every new purchase on that card from the day it is made, until a statement is paid whole again.'

/** One card or loan: what it owes, what it gets today and why, and what a later paycheck has to add. */
function debtLine(debt: SplitDebt, { now, paychecks }: TodayParts, format: LineFormat): string {
  const { money, locale } = format
  const { accountId, name } = debt
  const day = (date: string) => shortDate(date, locale)
  const move = now.moves.find((one) => one.kind === 'pay_debt' && one.accountId === accountId)
  const gets = move ? `gets ${money(move.amountCents)} now. ${move.reason}` : 'gets nothing now.'
  const finish = paychecks?.finishes.find((one) => one.accountId === accountId)
  const later = finish
    ? ` The ${day(finish.payday)} paycheck can pay the last ${money(finish.leftCents)} by ${day(finish.dueDate)}, at no interest.`
    : ''
  const minimum = paychecks?.minimums.find((one) => one.accountId === accountId)
  const rest = minimum
    ? ` Its minimum still needs ${money(minimum.leftCents)} by ${day(minimum.dueDate)}, which the ${day(minimum.payday)} paycheck ${minimum.covered ? 'covers' : 'cannot cover'}.`
    : ''
  return `- ${name}: ${owedWords(debt, format)}; ${gets}${later}${rest}`
}

/** The cash, every card and loan with something owed, and the names of the rest, so those are known too. */
export function todayLines(parts: TodayParts, format: LineFormat): string[] {
  const all = parts.ahead?.facts.debts ?? []
  const owing = all.filter(
    (debt) => debt.paydownCents + debt.statementCents + debt.minimumCents > 0,
  )
  const paid = all.filter((debt) => !owing.includes(debt)).map((debt) => debt.name)
  const debts = [
    ...owing.map((debt) => debtLine(debt, parts, format)),
    ...(paid.length > 0 ? [`- Nothing due now: ${paid.join(', ')}.`] : []),
  ]
  const heading = debts.length > 0 ? ['Their cards and loans:'] : []
  const cash = cashLine(parts, format)
  const stakes = owing.some((debt) => debt.startsCharging) ? [STATEMENT_STAKES] : []
  return [...(cash ? [cash] : []), ...heading, ...debts, ...stakes]
}
