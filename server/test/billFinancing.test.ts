import { describe, expect, it } from 'vitest'
import { financingOf, loansLeftOut, paysOff, type Financing } from '../src/domain/billFinancing.js'
import type { AccountKind } from '../src/domain/accountKinds.js'

const named = (name: string, financing: Financing | null = null, matchPattern?: string) => ({
  name,
  financing,
  matchPattern: matchPattern ?? null,
})

describe('what a bill pays off', () => {
  it.each([
    ['Car loan', 'loan'],
    ['Home mortgage', 'loan'],
    ['Affirm', 'loan'],
    ['Truck lease', 'lease'],
    // A car maker's lender takes loans and leases alike, so its name settles nothing.
    ['Acme Motor Finance', 'unsure'],
    ['Loan and lease center', 'unsure'],
    ['Rent', null],
    ['Financial Times', null],
    ['Sloane Gym', null],
  ])('reads %s as %s', (name, expected) => {
    expect(financingOf(named(name))).toBe(expected)
  })

  it('goes by the text that pays it too', () => {
    expect(financingOf(named('Truck', null, 'acme auto lending'))).toBe('loan')
  })

  it("takes the owner's word over the name", () => {
    expect(financingOf(named('Acme Motor Finance', 'lease'))).toBe('lease')
    expect(financingOf(named('Car loan', 'neither'))).toBe('neither')
    expect(financingOf(named('Uncle Joe', 'loan'))).toBe('loan')
  })

  it('ends some day unless it is a bill like any other', () => {
    const ends = (name: string, financing?: Financing) => paysOff(named(name, financing))
    expect(['Car loan', 'Truck lease', 'Acme Motor Finance'].map((name) => ends(name))).toEqual([
      true,
      true,
      true,
    ])
    expect(ends('Rent')).toBe(false)
    expect(ends('Car loan', 'neither')).toBe(false)
  })
})

describe('the loans no account holds', () => {
  const bill = (name: string, monthlyCents = 30_000, financing: Financing | null = null) => ({
    ...named(name, financing),
    id: name,
    monthlyCents,
  })
  const account = (
    name: string,
    minimumPaymentCents: number | null = null,
    kind: AccountKind = 'loan',
  ) => ({ name, minimumPaymentCents, kind })
  const names = (...of: Parameters<typeof loansLeftOut>) => loansLeftOut(...of).map((b) => b.name)

  it('lists loans, then what may be one, and never a lease or an everyday bill', () => {
    const bills = [
      bill('Rent'),
      bill('Acme Motor Finance', 40_000),
      bill('Truck lease'),
      bill('Student loan', 25_000),
      bill('Bike financing', 5_000, 'lease'),
    ]
    expect(loansLeftOut(bills, [])).toEqual([
      { billId: 'Student loan', name: 'Student loan', monthlyCents: 25_000, isLoan: true },
      {
        billId: 'Acme Motor Finance',
        name: 'Acme Motor Finance',
        monthlyCents: 40_000,
        isLoan: false,
      },
    ])
  })

  it('knows its account by the same name, a word of it, or the same payment', () => {
    const loan = [bill('Student loan')]
    expect(names(loan, [account(' student LOAN ')])).toEqual([])
    expect(names(loan, [account('Student 1234')])).toEqual([])
    expect(names(loan, [account('Navient', 30_050)])).toEqual([])
    expect(names(loan, [account('Navient', 31_000)])).toEqual(['Student loan'])
    // "Loan" alone tells no two apart.
    expect(names(loan, [account('Car loan')])).toEqual(['Student loan'])
  })

  it('counts only a loan account, and each for one bill', () => {
    const loan = bill('Student loan')
    expect(names([loan], [account('Student card', 30_000, 'credit_card')])).toEqual([
      'Student loan',
    ])
    const other = bill('Second student loan')
    expect(names([loan, other], [account('Student loan')])).toEqual(['Second student loan'])
  })
})
