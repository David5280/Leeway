// Actions to read and change settings: period, region, warnings, look and layout.

import { z } from 'zod'
import { recategorize } from '../domain/categorize.js'
import { keepPaycheckPlan } from '../domain/playbook/keepPlan.js'
import { checkBirthYear } from '../domain/retirement/assumptions.js'
import { choosesPlan } from '../domain/savings/planSettings.js'
import {
  getSettings,
  mergeSettings,
  saveSettings,
  settingsPatchSchema,
  type Settings,
} from '../domain/settings.js'
import { todayIn } from '../lib/dates.js'
import { defineAction } from './action.js'

/**
 * Settings as any caller sees them, without the owner's word on their pay:
 * get_pay reads that, so its payer salt and payer ids never leave the server.
 */
export const shownSettings = ({ pay: _pay, ...shown }: Settings) => shown

export const getSettingsAction = defineAction({
  name: 'get_settings',
  title: 'Get settings',
  description:
    "Read all preferences: budget period (monthly, weekly or per paycheck), time zone, currency, warning threshold, appearance, dashboard layout and the savings plan (emergency fund target in months, and which spending categories count as essential: null finds them from the bank codes or name of each category, counting housing, utilities, groceries, transport, health, insurance, child care and fixed loan payments, never credit card payments, with a loan or child care payment filed in another category, or an essential payment with no category, counted by its own bank code; a list counts exactly those categories, whole, never credit card payments; and goalsMonthlyCents, what goes to goals each month) and yourNames, the owner's own name as payment apps write it. The owner's pay is not here: read get_pay.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: async (ctx) => shownSettings(await getSettings(ctx.db)),
})

export const updateSettingsAction = defineAction({
  name: 'update_settings',
  title: 'Update settings',
  description:
    "Change any preferences. Only the fields given change. appearance and savingsPlan merge field by field (savingsPlan: emergencyFundMonths 1 to 24, essentialCategoryIds where null finds the essential categories from their names and bank codes and counts a loan or child care payment filed elsewhere by its own bank code, and a list counts exactly those categories, whole, savingsRateTargetPercent where null sets no target, goalsMonthlyCents: what goes to goals each month, filling them in their order, where null uses the pace Leeway sees, and cardPlan: how the paycheck plan pays cards beyond their minimums, split, shown to the owner as Split with savings (the default: the starter safety fund and the cards share what is left until the fund is full, then every spare dollar to cards), statement, shown as Pay statements in full (each statement balance first, then as split) or minimums, shown as Minimum payments (only the minimums, the rest to saving), payoffOrder: which debt extra goes to first, rate (the default, highest rate first, least interest) or balance (smallest balance first), starterCushionCents: the starter safety fund filled first (default 100000, 0 skips it), and cushionSharePercent: while it fills, the percent of what is left that goes to it rather than to cards (default 50), and debtFreeBy: the month (YYYY-MM-DD) every card should be paid off by, or null for none, which holds what the cards need for it before fun money each paycheck (preview it first with get_money_plan debtFreeBy and say how much fun money it takes); a change to any of these five plans the current pay period again, and safe to spend everywhere holds back what the plan still holds for cards, savings and later bills this pay period) and retirement merge field by field (retirement: birthYear from 110 years back to this year, retirementAge, returnPercent, inflationPercent, withdrawalPercent, monthlyContributionCents where null uses what Leeway found, targetMonthlyIncomeCents where null uses recent spending); yourNames, the owner's whole name as payment apps write it and other ways they write it (set only to names the owner gives, never guessed: family often share a surname), files every payment between people to or from one of them as a transfer; employerAddsPercent is what their job adds for each dollar more they put into its retirement plan (50 for 50 cents, 0 with no match or once they get all of it, null not known; only what the owner says); transfersStoppedOn is the day (YYYY-MM-DD) of the last transfer out of checking to an account Leeway cannot see, once the owner says they stopped sending them, so a usual month in get_horizon leaves out every one up to it, or null while they go on; homeBlocks lists the blocks shown under the picture on Home, first to last; period, dashboard.widgets, homeBlocks and yourNames replace the whole value.",
  input: settingsPatchSchema,
  scope: 'write',
  surface: 'all',
  run: async (ctx, patch) => {
    const settings = mergeSettings(await getSettings(ctx.db), patch)
    // Today where the owner lives, after any time zone change in the same patch.
    const today = todayIn(settings.timeZone, ctx.now())
    checkBirthYear(patch.retirement?.birthYear, today, 'retirement.birthYear')
    const saved = await saveSettings(ctx.db, settings)
    // New names file payments to or from them, and payments from a name taken out, again.
    if (patch.yourNames) await recategorize(ctx.db)
    // A new plan choice replans the pay period now, so the Payday screen shows it at once.
    if (choosesPlan(patch.savingsPlan)) await keepPaycheckPlan(ctx.db, saved, today, ctx.now())
    return shownSettings(saved)
  },
})
