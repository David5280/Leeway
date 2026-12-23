// get_card_direction: whether the cards are going down, paycheck by paycheck.
// It only reads.

import { z } from 'zod'
import { readCardDirection } from '../domain/cardDirection.js'
import { readPlaybook } from '../domain/playbook/read.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

const DESCRIPTION = [
  "Whether the owner's credit cards are going down: what was put on them against what was paid, for up to the last four pay periods (null without a card from a bank, a pay schedule and two pay periods of history).",
  'owedCents is owed on them now, startedCents when the first period began, and changeCents the difference (above zero, the cards went up).',
  'periods run oldest first, each from a payday (start) up to the next (end, not included), current for the one still running so far: chargedCents is charges, interest and fees less refunds, and paidCents payments. Pending ones are left out until they post, as the balance does not show them.',
  'room is what can still go on the cards before they stop going down, for the pay period from payday to until (next says it is the next paycheck, planned in the last two days before it lands; else this one): paysCents, what the plan pays them (or what was paid, when more), less chargedCents so far and interestCents, about what interest will still add, is roomCents (below zero, they go up). It is null when the plan pays them nothing.',
  "Read this before saying the owner is on the way to debt free: plan_debt_payoff's date assumes new charges are paid off each month, and this shows whether they have been. Amounts are in cents.",
].join(' ')

export const getCardDirectionAction = defineAction({
  name: 'get_card_direction',
  title: 'See whether the cards are going down',
  description: DESCRIPTION,
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { settings, today } = await settingsAndToday(ctx)
    const playbook = await readPlaybook(ctx.db, settings, today, ctx.now())
    return readCardDirection(ctx.db, settings, playbook)
  },
})
