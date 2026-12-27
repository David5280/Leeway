// Which categories hold fun money: everything that is no essential, by the
// owner's own pick or, without one, by name and bank code (essentials.ts).

import type { Category } from './categories.js'
import { currentEssentials } from './essentialSpending.js'
import { essentialIdsOf } from './essentials.js'
import { isEssential } from './playbook/splitSpending.js'
import type { Settings } from './settings.js'

/** Tells a category that holds fun money from one that holds essentials. */
export function funTest(
  categories: Category[],
  settings: Settings,
): (category: Category) => boolean {
  const picked = currentEssentials(categories, settings.savingsPlan.essentialCategoryIds)
  const essentialIds = essentialIdsOf(categories, picked)
  return (category) => !isEssential(category, essentialIds)
}
