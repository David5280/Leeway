// A change Chat offers, in the owner's words: what it changes, then each
// field it sets. Built from the input that will run, never from the model's
// own description, so the owner taps on exactly what happens. An id becomes
// the name of what it points at; an id that points at nothing is refused
// here, before the change is offered.

import type pg from 'pg'
import type { ChangeLine } from '../domain/chat/changeStore.js'
import { notFound } from '../errors.js'

type Db = pg.Pool | pg.PoolClient

/** What an id can point at, with how to read its name. */
const NAMES = {
  category: 'SELECT name FROM categories WHERE id = $1',
  bill: 'SELECT name FROM bills WHERE id = $1',
  goal: 'SELECT name FROM goals WHERE id = $1',
  account: 'SELECT COALESCE(display_name, name) AS name FROM accounts WHERE id = $1',
  transaction: `SELECT COALESCE(merchant_name, name) || ', ' || to_char(date, 'Mon FMDD') AS name
                FROM transactions WHERE id = $1`,
} as const

type Kind = keyof typeof NAMES

/** The word for each kind, as a line's label and in "Category not found". */
const KIND_WORDS: Record<Kind, string> = {
  category: 'Category',
  bill: 'Bill',
  goal: 'Goal',
  account: 'Account',
  transaction: 'Transaction',
}

/** Which input field names the thing an action changes, for actions that change one. */
const SUBJECTS: Partial<Record<string, { key: string; kind: Kind }>> = {
  update_category: { key: 'id', kind: 'category' },
  update_transaction: { key: 'id', kind: 'transaction' },
  split_transaction: { key: 'id', kind: 'transaction' },
  tag_transaction: { key: 'id', kind: 'transaction' },
  update_bill: { key: 'id', kind: 'bill' },
  mark_bill_paid: { key: 'id', kind: 'bill' },
  update_goal: { key: 'id', kind: 'goal' },
  add_to_goal: { key: 'id', kind: 'goal' },
  update_pension: { key: 'accountId', kind: 'account' },
}

/** Lists of what a change moves: empty, they move nothing, so they get no line. */
const ONLY_WHEN_SET = new Set(['addTags', 'removeTags'])

/** Fields that point at something else, by name, wherever they appear. */
const REFERENCES: Partial<Record<string, Kind>> = {
  categoryId: 'category',
  billId: 'bill',
  accountId: 'account',
}

async function nameOf(db: Db, kind: Kind, id: string): Promise<string> {
  const { rows } = await db.query<{ name: string }>(NAMES[kind], [id])
  if (!rows[0]) throw notFound(KIND_WORDS[kind])
  return rows[0].name
}

/** "budgetCents" as "Budget", "matchType" as "Match type". */
export function labelOf(key: string): string {
  const words = key
    .replace(/(Cents|Id|Ids|Percent)$/, '')
    .replace(/([A-Z])/g, ' $1')
    .toLowerCase()
  return words.charAt(0).toUpperCase() + words.slice(1)
}

/** A pension contribution: an amount from each paycheck, or a share of pay. */
type Contribution = { kind: 'amount'; cents: number } | { kind: 'percent'; percent: number }

function isContribution(value: object): value is Contribution {
  return 'kind' in value && ('cents' in value || 'percent' in value)
}

/** A plain value in words: money, a percent, yes or no, or the text itself. */
export function valueOf(key: string, value: unknown, money: (cents: number) => string): string {
  if (value === null) return 'None'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  if (typeof value === 'number') {
    if (key.endsWith('Cents')) return money(value)
    return /percent/i.test(key) ? `${value}%` : String(value)
  }
  if (Array.isArray(value)) return value.length > 0 ? value.map(String).join(', ') : 'None'
  if (typeof value === 'object' && isContribution(value)) {
    return value.kind === 'percent' ? `${value.percent}% of pay` : money(value.cents)
  }
  return typeof value === 'object' ? JSON.stringify(value) : String(value).replace(/_/g, ' ')
}

/** A split's parts as one line, "Household $12.00; Gifts $8.00", or "None" to put it back whole. */
async function partsLine(
  db: Db,
  parts: readonly { categoryId: string | null; amountCents: number }[],
  money: (cents: number) => string,
): Promise<ChangeLine> {
  const words: string[] = []
  for (const part of parts) {
    const name = part.categoryId ? await nameOf(db, 'category', part.categoryId) : 'Uncategorized'
    words.push(`${name} ${money(part.amountCents)}`)
  }
  return { label: 'Parts', value: words.length > 0 ? words.join('; ') : 'None' }
}

/** One field as a line, its id read as a name. */
async function lineOf(
  db: Db,
  key: string,
  value: unknown,
  money: (cents: number) => string,
): Promise<ChangeLine> {
  const kind = REFERENCES[key]
  if (kind && typeof value === 'string')
    return { label: KIND_WORDS[kind], value: await nameOf(db, kind, value) }
  if (key === 'ids' && Array.isArray(value)) {
    const names: string[] = []
    for (const id of value.slice(0, 3)) names.push(await nameOf(db, 'transaction', String(id)))
    const more = value.length > 3 ? ` and ${value.length - 3} more` : ''
    return { label: 'Transactions', value: names.join('; ') + more }
  }
  if (key === 'parts' && Array.isArray(value)) return partsLine(db, value, money)
  return { label: labelOf(key), value: valueOf(key, value, money) }
}

/**
 * The lines for a change: what it changes first (the category, bill or goal
 * by name), then each field the input sets, in the order given.
 */
export async function changeLines(
  db: Db,
  action: string,
  input: Record<string, unknown>,
  money: (cents: number) => string,
): Promise<ChangeLine[]> {
  const subject = SUBJECTS[action]
  const lines: ChangeLine[] = []
  if (subject) {
    const id = input[subject.key]
    if (typeof id !== 'string') throw notFound(KIND_WORDS[subject.kind])
    lines.push({ label: KIND_WORDS[subject.kind], value: await nameOf(db, subject.kind, id) })
  }
  // One at a time: db may be a transaction's client, which runs one query at once.
  for (const [key, value] of Object.entries(input)) {
    if (key === subject?.key || value === undefined) continue
    if (ONLY_WHEN_SET.has(key) && Array.isArray(value) && value.length === 0) continue
    lines.push(await lineOf(db, key, value, money))
  }
  return lines
}
