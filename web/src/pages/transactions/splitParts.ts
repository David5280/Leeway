// A split transaction as parts of one strip: each part under its category,
// then the rest under the transaction's own (the server's domain/splits.ts).
// Also reads the editor's typed parts back into cents. Pure.

import type { Category, Transaction } from '../../api/client'
import type { StripPart } from '../../components/charts/ShareStrip'
import { parseMoney } from '../../lib/typedMoney'

/** At most this many parts besides the rest, as the server allows. */
export const MAX_PARTS = 9

/** The name for money in no category, as the sheet says it. */
export const NO_CATEGORY = 'Needs a category'

/** A part as the editor holds it: its category and the amount as typed. */
export interface DraftPart {
  categoryId: string | null
  amount: string
}

type Part = Transaction['splits'][number]

/** What is left for the transaction's own category once the parts are carved out. */
export function restCents(tx: Pick<Transaction, 'amountCents'>, parts: readonly Part[]): number {
  return Math.abs(tx.amountCents) - parts.reduce((sum, part) => sum + Math.abs(part.amountCents), 0)
}

/**
 * The rest first, then each part, as strip parts of the whole amount. A
 * part's color is its category's, and money in no category is muted.
 */
export function splitStrip(
  tx: Pick<Transaction, 'amountCents' | 'categoryId'>,
  parts: readonly Part[],
  categories: readonly Category[],
): StripPart[] {
  const whole = Math.abs(tx.amountCents)
  const look = (categoryId: string | null) => {
    const category = categories.find((c) => c.id === categoryId)
    return { label: category?.name ?? NO_CATEGORY, color: category?.color ?? 'var(--tone-muted)' }
  }
  const rest = { key: 'rest', ...look(tx.categoryId), cents: restCents(tx, parts) }
  const carved = parts.map((part, at) => ({
    key: `part-${at}`,
    ...look(part.categoryId),
    cents: Math.abs(part.amountCents),
  }))
  return [rest, ...carved].map((part) => ({ ...part, part: part.cents / whole }))
}

/** The typed parts in cents, and why they cannot be saved (null when they can). */
export interface ReadDraft {
  parts: Part[]
  problem: string | null
}

/**
 * The typed parts in cents. Each needs an amount above nothing, and together
 * they must leave some of the whole for the rest, as the server checks too.
 */
export function readDraft(whole: number, drafts: readonly DraftPart[]): ReadDraft {
  const parts = drafts.map((draft) => ({
    categoryId: draft.categoryId,
    amountCents: parseMoney(draft.amount) ?? 0,
  }))
  if (parts.some((part) => part.amountCents <= 0)) {
    return { parts, problem: 'Give each part an amount' }
  }
  if (restCents({ amountCents: whole }, parts) <= 0) {
    return { parts, problem: 'The parts must add up to less than the whole' }
  }
  return { parts, problem: null }
}
