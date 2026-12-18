// What a paycheck moves into savings (toSavings.ts): the saving job's amount,
// and when it is $0, why, read off the split's own lines.

import { describe, expect, it } from 'vitest'
import { paycheckJobs } from '../src/domain/playbook/jobs.js'
import type { TrackedLine, TrackedSplit } from '../src/domain/playbook/progress.js'
import type { SplitLine } from '../src/domain/playbook/split.js'
import { line } from '../src/domain/playbook/splitLine.js'
import { toSavings } from '../src/domain/playbook/toSavings.js'

/** A tracked line: a split line with how much of it the banks show done. */
const tracked = (
  fields: Partial<SplitLine> & Pick<SplitLine, 'kind' | 'amountCents'>,
  doneCents = 0,
): TrackedLine => ({
  ...line({ label: fields.kind, reason: 'Why.', ...fields }),
  doneCents,
  done: doneCents >= fields.amountCents,
})

/** A split of these lines; the rest of its fields play no part here. */
const splitOf = (lines: TrackedLine[], shortCents = 0): TrackedSplit =>
  ({ lines, shortCents }) as unknown as TrackedSplit

const NO_PLAN = { billsCents: 0, setAsideCents: 0, everydayCents: null }

/** toSavings from a split, with the jobs read from it as the playbook reads them. */
const read = (split: TrackedSplit | null) => toSavings(split, paycheckJobs(split, NO_PLAN))

const SAPPHIRE = tracked({
  kind: 'debt',
  label: 'Sapphire Reserve',
  accountId: 'card-sapphire',
  amountCents: 222_185,
  minimumCents: 13_700,
  interestCents: 6_977,
})
const PRIME = tracked({
  kind: 'debt',
  label: 'Prime Visa',
  accountId: 'card-prime',
  amountCents: 71_064,
  minimumCents: 4_000,
})
const BILL = tracked({ kind: 'bill', amountCents: 77_753 })
const ESSENTIALS = tracked({ kind: 'essentials', amountCents: 72_452 }, 10_000)
const FUN = tracked({ kind: 'fun', amountCents: 112_412 })

describe('toSavings', () => {
  it("moves the saving job's amount, with how much the banks show moved", () => {
    const split = splitOf([
      BILL,
      ESSENTIALS,
      tracked({ kind: 'emergency_fund', amountCents: 50_000 }, 20_000),
      tracked({ kind: 'savings', amountCents: 10_000 }),
    ])
    expect(read(split)).toEqual({
      cents: 60_000,
      doneCents: 20_000,
      heldBy: null,
      firstCard: null,
    })
  })

  it('says cards come first when the plan sends what is left to them, naming the first', () => {
    expect(read(splitOf([BILL, SAPPHIRE, PRIME, ESSENTIALS, FUN]))).toEqual({
      cents: 0,
      doneCents: 0,
      heldBy: 'cards',
      firstCard: { accountId: 'card-sapphire', name: 'Sapphire Reserve', interestCents: 6_977 },
    })
  })

  it('skips a card given only its minimum when naming the first', () => {
    const minimumOnly = { ...SAPPHIRE, amountCents: 13_700 }
    expect(read(splitOf([minimumOnly, PRIME, FUN])).firstCard?.name).toBe('Prime Visa')
  })

  it('says the musts need more than the money when the split is short', () => {
    const minimumOnly = { ...SAPPHIRE, amountCents: 13_700 }
    expect(read(splitOf([BILL, minimumOnly, ESSENTIALS], 25_000))).toMatchObject({
      cents: 0,
      heldBy: 'short',
      firstCard: null,
    })
  })

  it('says bills and spending money take it all when no card gets extra', () => {
    const minimumOnly = { ...SAPPHIRE, amountCents: 13_700 }
    expect(read(splitOf([BILL, minimumOnly, ESSENTIALS, FUN]))).toMatchObject({
      cents: 0,
      heldBy: 'spending',
      firstCard: null,
    })
  })

  it("tells the plan's set-asides without a split, with no reason to give", () => {
    const plan = { billsCents: 80_000, setAsideCents: 7_000, everydayCents: 90_000 }
    expect(toSavings(null, paycheckJobs(null, plan))).toEqual({
      cents: 7_000,
      doneCents: 0,
      heldBy: null,
      firstCard: null,
    })
    expect(read(null)).toEqual({ cents: 0, doneCents: 0, heldBy: null, firstCard: null })
  })
})
