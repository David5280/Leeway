// Actions to tag transactions, list the tags in use and see what each came to.

import { z } from 'zod'
import { withTransaction } from '../db/pool.js'
import { getSettings } from '../domain/settings.js'
import {
  changeTags,
  tagChangeSchema,
  tagsInUse,
  tagTotals,
  tagTotalsInputSchema,
} from '../domain/tags.js'
import { defineAction } from './action.js'

export const tagTransactionAction = defineAction({
  name: 'tag_transaction',
  title: 'Tag a transaction',
  description:
    'Add tags to one transaction or take them off: the owner\'s own labels, like "vacation" or "wedding", that cut across categories. Name only the tags to add (addTags) and to take off (removeTags); the rest stay. At most 10 tags on a transaction. Tags are kept in lower case without a leading "#". See the tags in use with list_tags, a tag\'s transactions with list_transactions (tag), and what each tag came to with get_tag_totals.',
  input: tagChangeSchema,
  scope: 'write',
  surface: 'all',
  run: (ctx, change) => withTransaction(ctx.db, (db) => changeTags(db, change)),
})

export const listTagsAction = defineAction({
  name: 'list_tags',
  title: 'List tags',
  description:
    'Every tag on any transaction, the most used first, including tags on transactions left out of totals.',
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: (ctx) => tagsInUse(ctx.db),
})

export const getTagTotalsAction = defineAction({
  name: 'get_tag_totals',
  title: 'Tag totals',
  description:
    "Every tag in use between two dates (inclusive, YYYY-MM-DD; all time when left out), with what its transactions came to: money out and money in, in positive cents, how many, and the first and last date. The most spent first. It counts what budgets count: no transfers between the owner's accounts, nothing left out of totals or on a hidden account, and pending charges only when the owner counts them. A tag labels a whole transaction, so a split one counts in full.",
  input: tagTotalsInputSchema,
  scope: 'read',
  surface: 'all',
  run: async (ctx, range) => tagTotals(ctx.db, range, (await getSettings(ctx.db)).includePending),
})
