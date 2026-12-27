import { describe, expect, it } from 'vitest'
import { paychecksAfter } from '../src/domain/horizon/afterToday.js'
import type { DueItem, Stretch } from '../src/domain/horizon/stretches.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

/** A $30 minimum on the store card, due out of the first paycheck unless a test says otherwise. */
const minimum = (changes: Partial<DueItem> = {}): DueItem => ({
  name: 'Store Card payment',
  date: STORE_CARD.dueDate!,
  amountCents: STORE_CARD.minimumCents,
  billId: null,
  accountId: STORE_CARD.accountId,
  estimated: false,
  ...changes,
})
const RENT = minimum({ name: 'Rent', accountId: null, billId: 'rent', amountCents: 90_000 })
const NEXT_MONTH = minimum({ date: '2027-01-02', estimated: true })

const stretch = (from: string, changes: Partial<Stretch>): Stretch => ({
  from,
  to: from,
  paid: true,
  startCents: 200_000,
  due: [],
  everydayCents: 100_000,
  ...changes,
})

/** Today until payday with Acme's $50 minimum, a paycheck with rent and the store card's, and one after. */
const TODAY = stretch('2026-11-14', {
  paid: false,
  due: [minimum({ accountId: CARD.accountId, amountCents: 5_000 })],
})
const stretches = (due: DueItem[] = [RENT, minimum()]): Stretch[] => [
  TODAY,
  stretch('2026-11-27', { due }),
  stretch('2026-12-24', { due: [NEXT_MONTH] }),
]

const DEBTS = { debts: [CARD, STORE_CARD], payoffOrder: 'rate' as const }
/** $50 goes to Acme's minimum first; the rest goes to the store card, which charges more. */
const after = (toCardsCents: number, ahead = stretches()) =>
  paychecksAfter(ahead, DEBTS, { toCardsCents, heldCents: 0 })

describe('paychecksAfter', () => {
  it('takes what today pays off the minimum already billed, and names what is left', () => {
    const { stretches: left, spareCents, minimums } = after(6_800)
    expect(left[1]!.due.map((item) => item.amountCents)).toEqual([90_000, 1_200])
    expect(spareCents[1]).toBe(8_800)
    expect(minimums).toEqual([
      {
        accountId: STORE_CARD.accountId,
        name: 'Store Card',
        leftCents: 1_200,
        dueDate: '2026-12-02',
        payday: '2026-11-27',
        covered: true,
      },
    ])
  })

  it('leaves nothing due once today pays the minimum whole, but next month asks for its own', () => {
    const { stretches: left, minimums } = after(9_000)
    expect(left[1]!.due).toEqual([RENT])
    expect(left[2]!.due).toEqual([NEXT_MONTH])
    expect(minimums).toEqual([])
  })

  it('drops every payment of a card that is paid off', () => {
    const { stretches: left } = after(85_000)
    expect(left[2]!.due).toEqual([])
  })

  it('leaves what is due before payday whole: today’s payment is made of it', () => {
    expect(after(6_800).stretches[0]).toEqual(TODAY)
  })

  it('names no minimum on a card that gets nothing today', () => {
    const { stretches: left, minimums } = after(5_000)
    expect(left[1]!.due).toEqual([RENT, minimum()])
    expect(minimums).toEqual([])
  })

  it('says when the paycheck cannot find the rest', () => {
    const { minimums } = after(6_800, stretches([{ ...RENT, amountCents: 130_000 }, minimum()]))
    expect(minimums).toMatchObject([{ leftCents: 1_200, covered: false }])
  })

  it('leaves a minimum to the statement it is part of, when a paycheck pays that whole', () => {
    const free = { ...STORE_CARD, paydownCents: 0, startsCharging: true }
    const debts = { ...DEBTS, debts: [CARD, free] }
    const paid = paychecksAfter(stretches([minimum()]), debts, {
      toCardsCents: 6_800,
      heldCents: 0,
    })
    expect(paid.finishes).toMatchObject([{ leftCents: 78_200, payday: '2026-11-27' }])
    expect(paid.minimums).toEqual([])
  })
})
