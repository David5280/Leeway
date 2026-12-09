// Actions to tag transactions and see what each tag came to.

import { z } from 'zod'
import { withTransaction } from '../db/pool.js'
import { setTags, tagsSchema, tagTotals, tagTotalsInputSchema } from '../domain/tags.js'
import { defineAction } from './action.js'

export const setTagsAction = defineAction({
  name: 'set_tags',
  title: 'Tag a transaction',
  description:
    'Set the tags on one transaction: the owner\'s own labels, like "vacation" or "wedding", that cut across categories. Replaces any tags it had; an empty list clears them. Tags are kept in lower case without a leading "#". Find a tag\'s transactions with list_transactions (tag) and what each tag came to with get_tag_totals.',
  input: z.object({ id: z.uuid(), tags: tagsSchema }),
  scope: 'write',
  surface: 'all',
  run: (ctx, { id, tags }) => withTransaction(ctx.db, (db) => setTags(db, id, tags)),
})

export const getTagTotalsAction = defineAction({
  name: 'get_tag_totals',
  title: 'Tag totals',
  description:
    "Every tag in use between two dates (inclusive, YYYY-MM-DD; all time when left out), with what its transactions came to: money out and money in, in positive cents, how many, and the first and last date. The most spent first. A tag labels a whole transaction, so a split one counts in full; transfers between the owner's accounts and transactions left out of totals count toward nothing.",
  input: tagTotalsInputSchema,
  scope: 'read',
  surface: 'all',
  run: (ctx, range) => tagTotals(ctx.db, range),
})
