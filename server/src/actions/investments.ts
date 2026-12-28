// The action for what investment and retirement accounts hold and earn.

import { z } from 'zod'
import { loadInvestments } from '../domain/investments/read.js'
import { investmentsTotals } from '../domain/investments/summary.js'
import { defineAction } from './action.js'
import { today } from './today.js'

export const getInvestmentsAction = defineAction({
  name: 'get_investments',
  title: 'Get investments',
  description:
    "What each investment and retirement account holds, from its bank: every holding with its value, what was paid for it (costBasisCents, null when the bank does not say) and its gain, largest first; the account's gain on holdings with a known cost (unknownCost counts those left out); growth, how it has done since money first went in, the figure to lead with: growthCents is what it holds now less putInCents, what the owner put in (a rollover included, so moving money in is never growth), percent of that, since which day, incomeCents the dividends and interest in it, byHolding what each holding made with its own dividends, by securityId, and deposits what was put in after that day (null when the bank's trades don't reach back to the start: then give the gain on what was paid); the last year's dividends and interest (year.incomeCents), money put in less taken out (year.addedCents) and fees; and the latest buys, sales and dividends (amountCents positive is cash leaving the account's cash). totals adds every account together, with mix: what it is made of by kind of asset (US or international stock funds, single stocks, target-date funds, bonds, cash), largest first, funds sorted by what their names say they track. valueCents is what the holdings add up to and balanceCents what the account holds: when they are apart, the balance is the one to quote, since a bank's prices for holdings can be days older than its balance, and nothing is missing or counted twice. None of this is spending or income, and balances already count in net worth. Pass accountId for one account. Accounts whose bank does not share holdings are absent: list_connections says why.",
  input: z.object({ accountId: z.uuid().optional() }),
  scope: 'read',
  surface: 'all',
  run: async (ctx, { accountId }) => {
    const accounts = await loadInvestments(ctx.db, await today(ctx), accountId ?? null)
    return { accounts, totals: investmentsTotals(accounts) }
  },
})
