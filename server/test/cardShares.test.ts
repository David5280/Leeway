// Why each card gets its amount (cardShares.ts): each card's payment beside
// what it owed, in the order the money reaches them. Every amount is made up.

import { describe, expect, it } from 'vitest'
import { cardShares } from '../src/domain/playbook/cardShares.js'
import { splitPaycheck, type SplitDebt, type SplitFacts } from '../src/domain/playbook/split.js'
import { BASE, CARD, STORE_CARD } from './fixtures/split.js'

/** A card with its last statement paid, so only new charges are on it. */
const PAID_CARD: SplitDebt = {
  ...STORE_CARD,
  accountId: 'card-c',
  name: 'Paid Card',
  paydownCents: 0,
  statementCents: 0,
  minimumCents: 0,
  dueDate: null,
}

const shares = (facts: Partial<SplitFacts>) =>
  cardShares(splitPaycheck({ ...BASE, cardPlan: 'statement', ...facts }))

/** Each share as its name, what it is paid, and what stays owed. */
const amounts = (facts: Partial<SplitFacts>) =>
  shares(facts).map((share) => [share.name, share.amountCents, share.leftCents])

describe('cardShares', () => {
  it('puts a statement paid whole before part of a bigger one at a higher rate', () => {
    const store = { ...STORE_CARD, statementCents: 300_000, paydownCents: 300_000 }
    // $2,250 left after the musts: all of Acme's statement, then $300 of Store's.
    expect(amounts({ paycheckCents: 450_000, debts: [store, CARD] })).toEqual([
      ['Acme Card', 200_000, 0],
      ['Store Card', 30_000, 270_000],
    ])
  })

  it('explains a card with its rate, its statement and what paying it saves', () => {
    const [acme] = shares({ paycheckCents: 325_000, debts: [CARD] })
    expect(acme).toEqual({
      accountId: 'card-a',
      name: 'Acme Card',
      // $1,000 beyond the $50 minimum, of a $2,000 statement.
      amountCents: 105_000,
      reason: "All that's left goes here. The unpaid part is charged interest.",
      aprBps: 2499,
      owedCents: 200_000,
      onStatement: true,
      leftCents: 95_000,
      interestSavedCents: 2_083,
    })
  })

  it('keeps a card whose statement is paid, last, though the split has no line for it', () => {
    const paid = shares({ debts: [PAID_CARD, CARD] }).at(-1)
    expect(paid).toMatchObject({
      name: 'Paid Card',
      amountCents: 0,
      reason: 'Its last statement is paid. New charges come due on the next one.',
    })
  })

  it('says nothing is left when the musts take it all', () => {
    // Bills, the minimum and essentials outrun the paycheck.
    const facts = { paycheckCents: 210_000, debts: [CARD, STORE_CARD] }
    expect(shares(facts).map((share) => [share.name, share.amountCents, share.reason])).toEqual([
      ['Acme Card', 5_000, "The minimum due before payday, so there's no late fee."],
      ['Store Card', 0, 'Nothing is left for it this paycheck.'],
    ])
  })

  it('goes by the whole balance for a card with no statement', () => {
    const plain = { ...CARD, statementCents: 0, minimumCents: 0, minimumDueCents: 0 }
    expect(shares({ paycheckCents: 270_000, debts: [plain] })[0]).toMatchObject({
      amountCents: 50_000,
      owedCents: 200_000,
      onStatement: false,
      leftCents: 150_000,
    })
  })

  it('has nothing to say of a split kept before debts were recorded', () => {
    const { debts: _debts, ...split } = splitPaycheck({ ...BASE, debts: [CARD] })
    expect(cardShares(split)).toEqual([])
  })
})
