// get_pay_with: which card, if any, to put a new purchase on. It only reads.

import { z } from 'zod'
import { readPayWith } from '../domain/payWith.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

const DESCRIPTION = [
  'What to pay with today: which credit cards charge interest on a new purchase from the day it is made, and which cost nothing. Read it for "which card should I use?" and before saying a purchase should go on a card.',
  'charging holds the cards carrying a balance past a due date: on most cards every new purchase then costs interest at once. perHundredCents is what each $100 put on one costs for every month it stays there, monthlyCents the purchases put on it in a usual month (the last three ordinary ones, holidays aside, less refunds), and yearlyCents what those cost in a year even when each month is paid off, so say it is at least that. bills lists the tracked bills that go on that card, each with monthlyCents: changing how each is paid once moves it for good, so suggest those first. Rates and costs are null for a card with no rate yet.',
  'free holds the cards whose purchases cost nothing as long as statementCents is paid by its due date: what is left of the statement, less any 0% payment plan on it (list_payment_plans), and payBy the day (null with nothing left to pay). checking says whether there is a checking account, which never charges.',
  'Suggest a free card only for what the owner can pay in full when its statement comes. A card with a 0% offer is in neither list, as new purchases may not share its rate: tell them to check the offer. Card points are not counted. Amounts are in cents.',
].join(' ')

export const getPayWithAction = defineAction({
  name: 'get_pay_with',
  title: 'What to pay with',
  description: DESCRIPTION,
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    return readPayWith(ctx.db, today)
  },
})
