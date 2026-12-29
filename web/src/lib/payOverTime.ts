// The lengths a store's 0% offer usually comes in, to compare at a tap.

export const PLAN_MONTHS = ['6', '12', '24'] as const
export type PlanMonths = (typeof PLAN_MONTHS)[number]

/** The one shown first: the most common offer. */
export const USUAL_MONTHS: PlanMonths = '12'

/** Less than this is not worth a payment plan. */
export const LEAST_TO_SPREAD_CENTS = 10_000
