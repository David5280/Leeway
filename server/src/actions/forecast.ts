// get_forecast_history: what Leeway expected in the weeks before today, to
// tell whether the owner's dates are getting closer. It only reads.

import { z } from 'zod'
import { readForecastWeeks } from '../domain/forecastDays.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

const DESCRIPTION = [
  'What Leeway expected in each of the last 26 weeks, oldest first, kept once a day as it was then: day, owedCents (owed on the debts worth paying early), planMonthlyCents (free each month as the budgets had it), usualMonthlyCents (what a usual month really left, null when unknown), and the month each entry in the owner\'s list would be done, by its id ("cards" for the debts, as in get_horizon ahead.choice.order), on the plan (plan) and at the usual pace (usual). A date of null is over 50 years away.',
  "Use it with get_horizon, which has today's, for whether their dates are getting closer and why: less owed and more left in a usual month bring them closer. It starts the day this was added, so say from when. Compare the plan with the plan and the usual pace with the usual pace, never one with the other. Amounts are in cents.",
].join(' ')

export const getForecastHistoryAction = defineAction({
  name: 'get_forecast_history',
  title: 'See whether the dates are getting closer',
  description: DESCRIPTION,
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => {
    const { today } = await settingsAndToday(ctx)
    return readForecastWeeks(ctx.db, today)
  },
})
