// What fun money is. A category holds it when it is no essential, by the
// owner's own pick or, without one, by name and bank code (essentials.ts). Yet
// one like Pets holds toys and vet bills alike, so for a single purchase the
// bank's own code has a say too: some costs nobody chooses.

import { isUnder } from './bankCode.js'
import type { Category } from './categories.js'
import { currentEssentials } from './essentialSpending.js'
import { essentialIdsOf } from './essentials.js'
import { isEssential } from './playbook/splitSpending.js'
import type { Settings } from './settings.js'

/** The bank's codes for costs nobody chooses: care, a vet, taxes and permits, a repair. */
const NO_CHOICE = [
  'MEDICAL',
  'RENT_AND_UTILITIES',
  'GOVERNMENT_AND_NON_PROFIT_TAX_PAYMENT',
  'GOVERNMENT_AND_NON_PROFIT_GOVERNMENT_DEPARTMENTS_AND_AGENCIES',
  'HOME_IMPROVEMENT_REPAIR_AND_MAINTENANCE',
  'GENERAL_SERVICES_AUTOMOTIVE',
  'GENERAL_SERVICES_INSURANCE',
]

/** Whether a purchase with this bank code is one its owner could have passed on. */
export const isChoice = (bankCode: string): boolean =>
  !NO_CHOICE.some((code) => isUnder(bankCode, code))

/** Tells a category that holds fun money from one that holds essentials. */
export function funTest(
  categories: Category[],
  settings: Settings,
): (category: Category) => boolean {
  const picked = currentEssentials(categories, settings.savingsPlan.essentialCategoryIds)
  const essentialIds = essentialIdsOf(categories, picked)
  return (category) => !isEssential(category, essentialIds)
}
