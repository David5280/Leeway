// get_card_interest: what credit card balances cost in interest a month,
// and what the banks have charged in interest each month this past year.
// It only reads.

import { z } from 'zod'
import { listAccounts } from '../domain/accounts.js'
import { cardInterestTotal } from '../domain/cardInterest.js'
import { readInterestPaid } from '../domain/interestPaid.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

export const getCardInterestAction = defineAction({
  name: 'get_card_interest',
  title: 'Get credit card interest',
  description:
    "What each counted credit card carrying a balance would cost in interest a month, estimated as balance times APR over 12, and the total a month. Interest applies only to a balance carried past the due date: paying the full statement balance by then costs none, so present these as what carrying the balance costs. A card with its latest statement paid, or whose bank charged no interest on it (a 0% promotion), carries nothing and has monthlyInterestCents 0. Cards are those of kind credit_card. A card with no APR yet has monthlyInterestCents null and is counted in missingApr, left out of the total; the owner can add its APR with update_account (aprPercent) from the card's statement. Amounts are in cents. Cards are named as the app names them, with no account number. paid is what the banks actually charged in interest: months (the last twelve, oldest first, ending with the month under way, each its first day and cents) and totalCents over them; it is a cost of carrying debt, not spending the owner chose.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    const paid = await readInterestPaid(ctx.db, today)
    return { ...cardInterestTotal(await listAccounts(ctx.db)), paid }
  },
})
