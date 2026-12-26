import { describe, expect, it } from 'vitest'
import type { BillDue } from '../src/domain/cashFlow.js'
import {
  dueAhead,
  paydaysNeededTo,
  sparesAfter,
  stretchesAhead,
  tightestPaycheck,
  stretchesEnd,
  type StretchFacts,
} from '../src/domain/horizon/stretches.js'

const TODAY = '2026-11-14'
const PAYDAYS = ['2026-11-27', '2026-12-11', '2026-12-24', '2027-01-08']
const NONE_PAID = new Set<string>()

const bill = (name: string, dueDate: string, amountCents: number): BillDue => ({
  billId: name,
  name,
  dueDate,
  amountCents,
  overdue: dueDate < TODAY,
})
const RENT = [bill('Rent', '2026-12-01', 150_000), bill('Rent', '2027-01-01', 150_000)]
const CARD_PAYMENT: BillDue = {
  billId: null,
  accountId: 'card-a',
  name: 'Acme Card payment',
  dueDate: '2026-11-20',
  amountCents: 5_000,
  overdue: false,
}

const facts = (bills: BillDue[], changes: Partial<StretchFacts> = {}): StretchFacts => ({
  today: TODAY,
  paydays: PAYDAYS,
  paycheckCents: 300_000,
  cashCents: 120_000,
  due: dueAhead(bills, stretchesEnd(TODAY, PAYDAYS)),
  everydayLeftCents: 60_000,
  everydayPerPaycheckCents: 100_000,
  ...changes,
})

describe('stretchesEnd', () => {
  it('stops on the first payday five weeks out or later', () => {
    expect(stretchesEnd(TODAY, PAYDAYS)).toBe('2026-12-24')
    expect(stretchesEnd(TODAY, ['2026-12-01', '2027-01-01'])).toBe('2027-01-01')
  })

  it('looks six weeks ahead with no payday known', () => {
    expect(stretchesEnd(TODAY, [])).toBe('2026-12-26')
  })

  it('asks for paydays far enough out for monthly pay', () => {
    expect(paydaysNeededTo(TODAY)).toBe('2027-01-23')
  })
})

describe('dueAhead', () => {
  it("adds a card's next payments, marked as not billed yet, and leaves bills as listed", () => {
    expect(dueAhead([CARD_PAYMENT, ...RENT], '2026-12-24')).toEqual([
      expect.objectContaining({ date: '2026-11-20', accountId: 'card-a', estimated: false }),
      expect.objectContaining({ date: '2026-12-01', name: 'Rent', estimated: false }),
      expect.objectContaining({ date: '2026-12-20', accountId: 'card-a', estimated: true }),
    ])
  })
})

describe('stretchesAhead', () => {
  it('gives today until payday, then each whole paycheck', () => {
    const stretches = stretchesAhead(facts([CARD_PAYMENT, ...RENT]))
    expect(stretches.map(({ from, to, paid, startCents }) => [from, to, paid, startCents])).toEqual(
      [
        ['2026-11-14', '2026-11-26', false, 120_000],
        ['2026-11-27', '2026-12-10', true, 300_000],
        ['2026-12-11', '2026-12-23', true, 300_000],
      ],
    )
    expect(stretches.map((one) => one.due.map((item) => item.name))).toEqual([
      ['Acme Card payment'],
      ['Rent'],
      ['Acme Card payment'],
    ])
  })

  it('takes a bill due on payday from the new paycheck, and a late one from today', () => {
    const [now, next] = stretchesAhead(
      facts([bill('Water', '2026-11-10', 4_000), bill('Gas', '2026-11-27', 3_000)]),
    )
    expect(now!.due.map((item) => item.name)).toEqual(['Water'])
    expect(next!.due.map((item) => item.name)).toEqual(['Gas'])
  })

  it('is one stretch with no payday known', () => {
    const stretches = stretchesAhead(facts([], { paydays: [] }))
    expect(stretches).toHaveLength(1)
    expect(tightestPaycheck(stretches, sparesAfter(stretches, NONE_PAID))).toBeNull()
  })

  it('leaves out a payday today, which the cash already shows', () => {
    expect(stretchesAhead(facts([], { paydays: [TODAY, ...PAYDAYS] }))).toHaveLength(3)
  })
})

describe('sparesAfter and tightestPaycheck', () => {
  const stretches = stretchesAhead(facts([CARD_PAYMENT, ...RENT]))

  it('leaves what bills and everyday spending do not take', () => {
    const spares = sparesAfter(stretches, NONE_PAID)
    expect(spares).toEqual([55_000, 50_000, 195_000])
    expect(tightestPaycheck(stretches, spares)).toBe(1)
  })

  it('drops the payments of a card that is paid off', () => {
    expect(sparesAfter(stretches, new Set(['card-a']))).toEqual([60_000, 50_000, 200_000])
  })

  it('goes below zero for a short paycheck', () => {
    const short = stretchesAhead(facts(RENT, { paycheckCents: 200_000 }))
    expect(sparesAfter(short, NONE_PAID)[1]).toBe(-50_000)
  })

  it('takes the first of two paychecks as tight as each other', () => {
    const even = stretchesAhead(facts([]))
    expect(tightestPaycheck(even, sparesAfter(even, NONE_PAID))).toBe(1)
  })
})
