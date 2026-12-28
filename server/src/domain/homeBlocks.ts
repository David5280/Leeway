// The blocks under Home's picture that the owner can arrange: which show, and
// in what order. Kept in settings as the list of those shown, first to last,
// so a phone and a laptop open the same Home.

import { z } from 'zod'

/** Every block Home can show (web/src/horizon/blocks draws each one). */
export const HOME_BLOCKS = [
  'best_moves',
  'next_dollar',
  'goals',
  'unusual',
  'months',
  'made_of',
  'purchases',
  'summary',
] as const

export type HomeBlock = (typeof HOME_BLOCKS)[number]

/** Home as it first opens: the best moves outside the paycheck, what a spare dollar does, the owner's list, and what was out of the ordinary. */
export const DEFAULT_HOME_BLOCKS: HomeBlock[] = ['best_moves', 'next_dollar', 'goals', 'unusual']

export const homeBlocksSchema = z
  .array(z.enum(HOME_BLOCKS))
  .refine((blocks) => new Set(blocks).size === blocks.length, 'Each block can only appear once')
