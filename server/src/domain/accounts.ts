// Accounts from banks and added by hand, with balances for net worth.

import { z } from 'zod'
import type { Db } from '../db/pool.js'
import { AppError, notFound } from '../errors.js'
import { distinctAccountNames } from './accountName.js'
import { isCounted, isShared } from './accountSharing.js'
import { recategorize } from './categorize.js'
import {
  BANK_DETAILS_COLUMN,
  toBankDetails,
  type BankDetails,
  type StoredBankDetails,
} from './liabilities/details.js'
import { untieStaleLoans } from './loanLinks.js'
import { possibleReturns } from './unshared.js'
import { OWNED_PERCENT_COLUMN, OWNED_PERCENT_JOIN } from './ownedShare.js'
import type { PaymentPlan } from './paymentPlans/plan.js'
import { PAYMENT_PLANS_COLUMN } from './paymentPlans/store.js'
import {
  ACCOUNT_KINDS,
  choiceThatFits,
  kindFitsType,
  kindOf,
  type AccountKind,
} from './accountKinds.js'

export const ACCOUNT_TYPES = [
  'depository',
  'credit',
  'loan',
  'investment',
  'property',
  'other',
] as const
export type AccountType = (typeof ACCOUNT_TYPES)[number]

/** Credit cards and loans are money owed; their balance counts against net worth. */
export const LIABILITY_TYPES: readonly AccountType[] = ['credit', 'loan']

export interface Account {
  id: string
  connectionId: string | null
  institutionName: string | null
  /**
   * The name shown everywhere: the owner's own, or the bank's short name and
   * the account's in plain case, like "Chase Total Checking" (see accountName.ts).
   */
  name: string
  /** The owner's own name for the account, or null for none. */
  nickname: string | null
  /** The account's name as the bank sends it, or as typed for one added by hand. */
  bankName: string
  /** The product's official name as the bank sends it, or null (see accountName.ts). */
  officialName: string | null
  mask: string | null
  type: AccountType
  subtype: string | null
  /** For credit and loan accounts, the amount owed. */
  balanceCents: number | null
  availableCents: number | null
  creditLimitCents: number | null
  currency: string
  hidden: boolean
  manual: boolean
  balanceUpdatedAt: string | null
  /**
   * When the bank stopped sharing this account (see unshared.ts), or null
   * while it still does. Its balance then stays out of every total, and
   * balanceUpdatedAt says when it was last read.
   */
  unsharedAt: string | null
  /**
   * For an account no longer shared: the name of a newer account at the same
   * login that may be this one back under a new id, so its history may now be
   * here twice (see possibleReturns). Null otherwise.
   */
  mayBeBackAs: string | null
  /**
   * Yearly interest rate for a card or loan, such as 24.99: the owner's own,
   * or else the bank's (aprFromBank).
   */
  aprPercent: number | null
  /** True when aprPercent is the bank's, because the owner set none. */
  aprFromBank: boolean
  /**
   * The required monthly payment for a card or loan: the owner's own, or else
   * the minimum on the bank's latest statement (minimumFromBank).
   */
  minimumPaymentCents: number | null
  /** True when minimumPaymentCents is the bank's, because the owner set none. */
  minimumFromBank: boolean
  /** What the bank says about a card or loan beyond its balance; null when it says nothing. */
  bankDetails: BankDetails | null
  /**
   * The owner's own low-balance warning: warn below this. Null follows the
   * default (see accountAlerts.ts) and 0 turns the warning off.
   */
  lowBalanceCents: number | null
  /** The owner's own words about it, like where its money came from. */
  note: string | null
  /** The owner's pick of kind; null follows the automatic one. */
  kindChoice: AccountKind | null
  /** What kind of account this is (see accountKinds.ts). */
  kind: AccountKind
  /**
   * The owner's share in percent: 100, or less for a thing owned with someone
   * else; a loan tied to that thing shares its percent (ownedShare.ts).
   */
  ownedPercent: number
  /** Purchases on it paid off in monthly parts at 0%, as the owner entered them. */
  paymentPlans: PaymentPlan[]
}

const SELECT = `
  SELECT a.id, a.connection_id AS "connectionId", c.institution_name AS "institutionName",
    a.display_name AS nickname, a.name AS "bankName", a.official_name AS "officialName", a.mask, a.type, a.subtype,
    a.balance_cents AS "balanceCents", a.available_cents AS "availableCents",
    a.credit_limit_cents AS "creditLimitCents", a.currency, a.hidden,
    a.connection_id IS NULL AS manual, a.balance_updated_at AS "balanceUpdatedAt",
    a.unshared_at AS "unsharedAt",
    coalesce(a.apr_bps, l.apr_bps) / 100.0 AS "aprPercent",
    -- Both flags are false, never null, for an account the bank says nothing more about.
    a.apr_bps IS NULL AND l.apr_bps IS NOT NULL AS "aprFromBank",
    -- A statement with nothing due says nothing about the usual payment.
    coalesce(a.minimum_payment_cents, nullif(l.minimum_payment_cents, 0)) AS "minimumPaymentCents",
    a.minimum_payment_cents IS NULL AND coalesce(l.minimum_payment_cents, 0) > 0
      AS "minimumFromBank",
    ${BANK_DETAILS_COLUMN} AS "bankDetails",
    a.low_balance_cents AS "lowBalanceCents", a.note, a.kind AS "kindChoice", a.created_at AS "createdAt",
    ${OWNED_PERCENT_COLUMN} AS "ownedPercent",
    ${PAYMENT_PLANS_COLUMN} AS "paymentPlans"
  FROM accounts a LEFT JOIN connections c ON c.id = a.connection_id
    LEFT JOIN account_liabilities l ON l.account_id = a.id
    ${OWNED_PERCENT_JOIN}`

/** An account as stored, before its name, kind and possible return are worked out. */
type AccountRow = Omit<Account, 'name' | 'kind' | 'mayBeBackAs' | 'bankDetails'> & {
  createdAt: Date
  bankDetails: StoredBankDetails | null
}

/**
 * Every account, hidden ones too, named side by side so no two share a name
 * (see accountName.ts), with its kind worked out (see accountKinds.ts) and,
 * when no longer shared, the account it may be back as (see unshared.ts).
 * Oldest first, so adding an account never renames another.
 */
async function namedAccounts(db: Db): Promise<Account[]> {
  const { rows } = await db.query<AccountRow>(`${SELECT} ORDER BY a.created_at, a.id`)
  const names = distinctAccountNames(rows)
  const returns = possibleReturns(rows)
  return rows.map(({ createdAt: _created, bankDetails, ...row }) => {
    const backId = returns.get(row.id)
    return {
      ...row,
      bankDetails: toBankDetails(bankDetails),
      name: names.get(row.id)!,
      kind: kindOf(row),
      mayBeBackAs: backId === undefined ? null : names.get(backId)!,
    }
  })
}

/** By kind of account, then by the name shown. Names are worked out here, so SQL cannot sort them. */
const inListOrder = (a: Account, b: Account) =>
  a.type.localeCompare(b.type) || a.name.localeCompare(b.name)

/**
 * Every account, or with `includeHidden` false only the counted ones: those
 * neither hidden nor no longer shared by their bank, whose balances add up.
 */
export async function listAccounts(db: Db, includeHidden = true): Promise<Account[]> {
  const accounts = await namedAccounts(db)
  return accounts.filter((account) => includeHidden || isCounted(account)).sort(inListOrder)
}

export async function getAccount(db: Db, id: string): Promise<Account> {
  const account = (await namedAccounts(db)).find((one) => one.id === id)
  if (!account) throw notFound('Account')
  return account
}

/**
 * Each account's name by id, for anything that shows an account beside other
 * data: transactions, goals, debts, imports. The same names listAccounts gives.
 */
export async function accountNames(db: Db): Promise<Map<string, string>> {
  const accounts = await namedAccounts(db)
  return new Map(accounts.map((account) => [account.id, account.name]))
}

/**
 * The masks of every account, hidden ones included, so that no transaction
 * name shows any of them (see safeName.ts).
 */
export async function accountMasks(db: Db): Promise<string[]> {
  const { rows } = await db.query<{ mask: string }>(
    'SELECT mask FROM accounts WHERE mask IS NOT NULL',
  )
  return rows.map((row) => row.mask)
}

export const manualAccountInputSchema = z.object({
  name: z.string().trim().min(1).max(80),
  type: z.enum(ACCOUNT_TYPES),
  subtype: z.string().max(40).nullable().default(null),
  /** For a loan or card, what you owe, as a positive number. */
  balanceCents: z.number().int(),
  creditLimitCents: z.number().int().min(0).nullable().default(null),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .default('USD'),
})

export async function createManualAccount(
  db: Db,
  input: z.infer<typeof manualAccountInputSchema>,
): Promise<Account> {
  return insertManualAccount(db, { ...input, kind: null })
}

/** What a manual account is stored with, for adding one of any kind. */
export interface ManualAccountRow {
  name: string
  type: AccountType
  subtype: string | null
  /** Null for an account whose balance the owner does not know, such as a pension. */
  balanceCents: number | null
  creditLimitCents: number | null
  currency: string
  /** The owner's pick of kind, or null to follow the automatic one. */
  kind: AccountKind | null
}

/** Adds an account by hand: through create_account, or as a pension (retirement/pensionStore.ts). */
export async function insertManualAccount(db: Db, row: ManualAccountRow): Promise<Account> {
  const { rows } = await db.query<{ id: string }>(
    `INSERT INTO accounts (name, type, subtype, balance_cents, credit_limit_cents, currency,
       kind, balance_updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, now()) RETURNING id`,
    [
      row.name,
      row.type,
      row.subtype,
      row.balanceCents,
      row.creditLimitCents,
      row.currency,
      row.kind,
    ],
  )
  return getAccount(db, rows[0]!.id)
}

export const accountPatchSchema = z
  .object({
    /** Your own label for the account. Null goes back to the bank's name. */
    displayName: z.string().trim().min(1).max(80).nullable(),
    hidden: z.boolean(),
    /** Debt terms, for payoff plans. Any account can carry them; they matter for cards and loans. */
    aprPercent: z.number().min(0).max(100).multipleOf(0.01).nullable(),
    minimumPaymentCents: z.number().int().min(0).nullable(),
    /** Warn when the balance drops below this. Null follows the default; 0 turns it off. */
    lowBalanceCents: z.number().int().min(0).nullable(),
    /** A few words about it, like where its money came from. Null takes them off. */
    note: z.string().trim().min(1).max(120).nullable(),
    /** What kind of account it is. Null goes back to the kind worked out from the bank. */
    kind: z.enum(ACCOUNT_KINDS).nullable(),
    // The rest only apply to manual accounts; bank accounts get them from the bank.
    balanceCents: z.number().int(),
    creditLimitCents: z.number().int().min(0).nullable(),
    type: z.enum(ACCOUNT_TYPES),
    subtype: z.string().max(40).nullable(),
  })
  .partial()

export type AccountPatch = z.infer<typeof accountPatchSchema>

/**
 * Refuses a patch the account cannot take: bank-owned fields on a linked
 * account, or a kind that does not fit its type (a card marked as savings).
 */
function assertPatchFits(account: Account, patch: AccountPatch): void {
  const manualOnly = (['balanceCents', 'creditLimitCents', 'type', 'subtype'] as const).filter(
    (key) => patch[key] !== undefined,
  )
  if (!account.manual && manualOnly.length) {
    throw new AppError(
      'invalid_input',
      `${manualOnly.join(', ')} come from the bank for linked accounts and cannot be edited`,
    )
  }
  if (patch.kind && !kindFitsType(patch.kind, patch.type ?? account.type)) {
    throw new AppError(
      'invalid_input',
      'A card or loan can only be a credit card, a loan or other, and an account you own cannot be either',
    )
  }
}

/**
 * The pick of kind a patch stores: the one it gives, if any. Otherwise a new
 * type drops a pick that no longer fits it, such as savings on a loan, so the
 * old pick cannot come back later. Undefined leaves the stored pick as it is.
 */
function kindToStore(account: Account, patch: AccountPatch): AccountKind | null | undefined {
  if (patch.kind !== undefined || !patch.type) return patch.kind
  return choiceThatFits(account.kindChoice, patch.type)
}

/** A field as its CASE takes it: whether the patch gives one at all, then the value, null to clear it. */
const given = <T>(value: T | null | undefined): [boolean, T | null] => [
  value !== undefined,
  value ?? null,
]

/** A yearly rate as stored, in basis points: 24.99% is 2499. */
const toBps = (percent: number | null | undefined) =>
  typeof percent === 'number' ? Math.round(percent * 100) : percent

export async function updateAccount(db: Db, id: string, patch: AccountPatch): Promise<Account> {
  const account = await getAccount(db, id)
  assertPatchFits(account, patch)
  const kind = kindToStore(account, patch)
  await db.query(
    `UPDATE accounts SET
       display_name = CASE WHEN $2 THEN $3 ELSE display_name END,
       hidden = coalesce($4, hidden),
       balance_cents = coalesce($5, balance_cents),
       credit_limit_cents = CASE WHEN $6 THEN $7 ELSE credit_limit_cents END,
       type = coalesce($8, type),
       subtype = CASE WHEN $9 THEN $10 ELSE subtype END,
       balance_updated_at = CASE WHEN $5::bigint IS NULL THEN balance_updated_at ELSE now() END,
       apr_bps = CASE WHEN $11 THEN $12 ELSE apr_bps END,
       minimum_payment_cents = CASE WHEN $13 THEN $14 ELSE minimum_payment_cents END,
       low_balance_cents = CASE WHEN $15 THEN $16 ELSE low_balance_cents END,
       kind = CASE WHEN $17 THEN $18 ELSE kind END,
       note = CASE WHEN $19 THEN $20 ELSE note END
     WHERE id = $1`,
    [
      id,
      ...given(patch.displayName),
      patch.hidden ?? null,
      patch.balanceCents ?? null,
      ...given(patch.creditLimitCents),
      patch.type ?? null,
      ...given(patch.subtype),
      ...given(toBps(patch.aprPercent)),
      ...given(patch.minimumPaymentCents),
      ...given(patch.lowBalanceCents),
      ...given(kind),
      ...given(patch.note),
    ],
  )
  // A card counted or left out changes whether payments to it are transfers.
  const hiddenChanged = patch.hidden !== undefined && patch.hidden !== account.hidden
  if (hiddenChanged && account.type === 'credit') await recategorize(db)
  const updated = await getAccount(db, id)
  // What it is may have changed, so a loan tied to or from it may no longer fit.
  if (changesWhatItIs(patch)) await untieStaleLoans(db, updated)
  return updated
}

/** Whether a patch can change what an account is: its type, subtype or kind. */
const changesWhatItIs = (patch: AccountPatch) =>
  patch.type !== undefined || patch.subtype !== undefined || patch.kind !== undefined

const stillShared = () =>
  new AppError(
    'invalid_input',
    'Linked bank accounts go away when you remove their bank connection; you can hide this one instead',
  )

/**
 * Deletes an account and its transactions: one added by hand, or a bank
 * account the bank no longer shares. One the bank still shares would only
 * come back on the next sync, so it can be hidden instead.
 */
export async function deleteAccount(db: Db, id: string): Promise<void> {
  const account = await getAccount(db, id)
  if (!account.manual && isShared(account)) throw stillShared()
  // The condition is checked again as the row is deleted: a sync that shares
  // the account again between the read above and here must not lose it.
  const { rowCount } = await db.query(
    'DELETE FROM accounts WHERE id = $1 AND (connection_id IS NULL OR unshared_at IS NOT NULL)',
    [id],
  )
  if (!rowCount) {
    const { rowCount: exists } = await db.query('SELECT 1 FROM accounts WHERE id = $1', [id])
    throw exists ? stillShared() : notFound('Account')
  }
  // Payments to a card no longer here count as spending again (categorize.ts).
  if (account.type === 'credit' && !account.manual) await recategorize(db)
}
