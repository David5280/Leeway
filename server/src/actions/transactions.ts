// Actions to search, categorize, annotate and add transactions.

import { z } from 'zod'
import { withTransaction } from '../db/pool.js'
import {
  createManualTransaction,
  deleteManualTransaction,
  manualTransactionInputSchema,
} from '../domain/manualTransactions.js'
import { fileAsOwnMoney } from '../domain/ownMoney.js'
import { MAX_PARTS, splitPartSchema, splitTransaction } from '../domain/splits.js'
import {
  setCategory,
  transactionPatchSchema,
  updateTransaction,
} from '../domain/transactionChanges.js'
import { listTransactions, transactionFilterSchema } from '../domain/transactions.js'
import { transactionTotals, transactionTotalsInputSchema } from '../domain/transactionTotals.js'
import type { AppContext } from '../context.js'
import { defineAction } from './action.js'
import { settingsAndToday } from './today.js'

/** An agent's search matches only what it can read: the display name, and the note but in Chat. */
const searchScope = ({ agent, chat }: AppContext) => ({
  searchBankText: !agent,
  searchNotes: !chat,
})

export const listTransactionsAction = defineAction({
  name: 'list_transactions',
  title: 'List transactions',
  description:
    'Search transactions, newest first. Amounts are in cents: positive is money out, negative is money in. Filter by date range (inclusive, YYYY-MM-DD), category id or "uncategorized", account (accountId for one, accountIds for several), text, a tag (the owner\'s own label), amount, or the merchant of another transaction (sameMerchantAs, its id). Returns one page plus the total count. A payment between people (Zelle, Venmo and the like) carries "person": the app, the direction (read from the amount) and the other person\'s name when known. "displayName" is the readable name to use when talking about a transaction ("name" is the bank\'s raw text). A transfer between two of the owner\'s accounts carries "transfer", the other side, and is named after both accounts; transfers count toward no spending or income.',
  input: transactionFilterSchema,
  scope: 'read',
  surface: 'all',
  run: (ctx, filter) => listTransactions(ctx.db, filter, searchScope(ctx)),
})

export const getTransactionTotalsAction = defineAction({
  name: 'get_transaction_totals',
  title: 'Get what transactions come to',
  description:
    'What the transactions a filter matches come to, for questions like "how much do I spend on coffee?" or "what did I pay this shop last year?". Takes list_transactions\' own filters. total is over the dates given (start and end, inclusive), or everything held: spentCents (less refunds), incomeCents (filed as income) and count. biggest is the largest purchase in them. months is the same search in each of the last 12 calendar months, oldest first, whatever the dates given; the last one is still running (current true). averageMonth is over the whole months the bank history covers, null before there is one: lead with it when asked what something costs a month. Counted as budgets are: transfers between the owner\'s accounts, transactions left out of totals and hidden accounts are left out, and only the part of a split transaction in the category asked about counts. Amounts are in cents.',
  input: transactionTotalsInputSchema,
  scope: 'read',
  surface: 'all',
  run: async (ctx, filter) => {
    const { settings, today } = await settingsAndToday(ctx)
    const { includePending } = settings
    return transactionTotals(ctx.db, filter, { today, includePending }, searchScope(ctx))
  },
})

export const updateTransactionAction = defineAction({
  name: 'update_transaction',
  title: 'Update a transaction',
  description:
    'Change one transaction: set its category by hand (sticks through rules and syncs; null hands it back to the rules), add a note, or exclude it from all totals. Date, name and amount can only be edited on transactions entered by hand.',
  input: transactionPatchSchema.extend({ id: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: (ctx, { id, ...patch }) => withTransaction(ctx.db, (db) => updateTransaction(db, id, patch)),
})

export const splitTransactionAction = defineAction({
  name: 'split_transaction',
  title: 'Split a transaction',
  description:
    "File parts of one transaction under other categories, such as the household items in a grocery run. Each part is an amount in positive cents carved out of the whole; what is left stays under the transaction's own category, so the parts must add up to less than the whole. Replaces any split it had; no parts puts it back whole. Budgets, spending and reports all count each part under its category.",
  input: z.object({ id: z.uuid(), parts: z.array(splitPartSchema).max(MAX_PARTS) }),
  scope: 'write',
  surface: 'all',
  run: (ctx, { id, parts }) => withTransaction(ctx.db, (db) => splitTransaction(db, id, parts)),
})

export const categorizeTransactionsAction = defineAction({
  name: 'categorize_transactions',
  title: 'Categorize transactions',
  description:
    'Set the category of several transactions at once, by hand. Use null to hand them back to the rules. To categorize future ones too, create a rule.',
  input: z.object({ ids: z.array(z.uuid()).min(1).max(500), categoryId: z.uuid().nullable() }),
  scope: 'write',
  surface: 'all',
  run: (ctx, { ids, categoryId }) =>
    withTransaction(ctx.db, async (db) => ({ updated: await setCategory(db, ids, categoryId) })),
})

export const fileAsOwnMoneyAction = defineAction({
  name: 'file_as_own_money',
  title: 'File a payment as your own money',
  description:
    'For a payment between people (one that carries "person") that the owner says was them, such as a Zelle from their own account at another bank: adds the name it shows to the owner\'s names (settings yourNames), so every payment to or from that name files as a transfer, never spending or income; a second call for the same name adds nothing. Only on the owner\'s word, never because names look alike: family often share a name.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: (ctx, { id }) => withTransaction(ctx.db, (db) => fileAsOwnMoney(db, id)),
})

export const createTransactionAction = defineAction({
  name: 'create_transaction',
  title: 'Add a transaction',
  description:
    'Record a transaction by hand, such as cash spending. amountCents is positive for money out. It is categorized by the rules unless a category is given.',
  input: manualTransactionInputSchema,
  scope: 'write',
  surface: 'all',
  run: (ctx, input) => withTransaction(ctx.db, (db) => createManualTransaction(db, input)),
})

export const deleteTransactionAction = defineAction({
  name: 'delete_transaction',
  title: 'Delete a transaction',
  description:
    'Delete a transaction that was entered by hand. Bank transactions cannot be deleted; exclude them instead.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { id }) => {
    await deleteManualTransaction(ctx.db, id)
    return { deleted: true }
  },
})
