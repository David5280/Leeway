// Each card plan's name as the owner reads it everywhere: on every screen
// (the web app imports this file) and in the assistant's words. The stored
// names (savings/planSettings.ts) are for code; these are for people.

/** The card plans by their stored names. */
type CardPlan = 'split' | 'statement' | 'minimums'

export const CARD_PLAN_NAMES: Record<CardPlan, string> = {
  split: 'Split with savings',
  statement: 'Pay statements in full',
  minimums: 'Minimum payments',
}
