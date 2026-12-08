// Money a payment app moved between the owner and an account of theirs that
// Leeway cannot see: a Zelle "From Jane Doe" when the owner is Jane Doe.
//
// Only the owner can say a name is theirs, since family often share one, so
// Leeway never guesses. One tap on such a payment files every payment to or
// from that name as a transfer: a rule that reads the name the app shows,
// into the transfer category. The rule is the one record of it, listed with
// the owner's other rules; pay, totals and the savings rate all read the
// category it gives (a transfer is never spending or income).

import type { Db } from '../db/pool.js'
import { AppError, notFound } from '../errors.js'
import { accountMasks } from './accounts.js'
import { personPayment } from './betweenPeople.js'
import { listCategories } from './categories.js'
import { makeTransferCategory, recategorize } from './categorize.js'
import { createRule, listRules, type Rule } from './rules.js'
import { safePerson } from './transactionName.js'
import type { Movement } from './transfers.js'

/** What filing a payment as the owner's own money did. */
export interface OwnMoneyFiled {
  /** The rule that files every payment to or from the name, new or already there. */
  rule: Rule
  /** How many transactions changed category. */
  recategorized: number
}

/** The name a stored payment between people shows for the other side, if any. */
async function counterpartyOf(db: Db, transactionId: string): Promise<string | null> {
  const { rows } = await db.query<Movement>(
    `SELECT t.name, t.merchant_name AS "merchantName", t.amount_cents AS "amountCents",
       t.provider_category_primary AS "providerCategoryPrimary",
       t.provider_category_detailed AS "providerCategoryDetailed",
       a.type AS "accountType"
     FROM transactions t JOIN accounts a ON a.id = t.account_id WHERE t.id = $1`,
    [transactionId],
  )
  if (!rows[0]) throw notFound('Transaction')
  // The name as the app shows it, which never holds an account number.
  return safePerson(personPayment(rows[0]), await accountMasks(db))?.counterparty ?? null
}

/** The rule already filing this name as a transfer, so a second tap adds nothing. */
function ruleFor(rules: Rule[], name: string, categoryId: string): Rule | undefined {
  return rules.find(
    (rule) =>
      rule.reads === 'shown_name' &&
      rule.matchType === 'contains' &&
      rule.pattern.toLowerCase() === name.toLowerCase() &&
      rule.categoryId === categoryId &&
      rule.minAmountCents === null &&
      rule.maxAmountCents === null,
  )
}

/**
 * Files every payment to or from the person a payment names as money moved
 * between the owner's own accounts, as the owner said it was them. Run in a
 * database transaction, since it may make a category and a rule.
 */
export async function fileAsOwnMoney(db: Db, transactionId: string): Promise<OwnMoneyFiled> {
  const name = await counterpartyOf(db, transactionId)
  if (!name) {
    throw new AppError('invalid_input', 'Only a payment to or from a named person can be yours')
  }
  const category = await makeTransferCategory(db, await listCategories(db))
  if (!category) {
    throw new AppError('conflict', 'Add a transfer category first: every usual name is taken')
  }
  // "contains" on the shown name catches both ways: "From Jane Doe" and "To Jane Doe".
  const rule =
    ruleFor(await listRules(db), name, category.id) ??
    (await createRule(
      db,
      {
        field: 'description',
        matchType: 'contains',
        pattern: name,
        minAmountCents: null,
        maxAmountCents: null,
        categoryId: category.id,
      },
      { reads: 'shown_name' },
    ))
  return { rule, recategorized: await recategorize(db) }
}
