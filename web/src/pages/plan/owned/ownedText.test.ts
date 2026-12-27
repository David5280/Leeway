// Words for what is entered by hand: each row's detail and age, and the
// form's starting text.

import { describe, expect, it } from 'vitest'
import { isOwedKind, itemDetail, ownedText, updatedWords, type OwnedItem } from './ownedText'

/** A home worth $300,000 entered by hand, counted in net worth. */
function item(extra: Partial<OwnedItem> = {}): OwnedItem {
  return {
    id: 'h1',
    name: 'House',
    kind: 'home',
    side: 'owned',
    amountCents: 30_000_000,
    aprPercent: null,
    monthlyPaymentCents: null,
    loanId: null,
    loanName: null,
    ownedPercent: 100,
    yoursCents: 30_000_000,
    equityCents: null,
    updatedOn: '2026-11-01',
    inNetWorth: true,
    enteredByYou: true,
    ...extra,
  }
}

describe('a row under its name', () => {
  it('says the kind, and the loan against it or its rate', () => {
    expect(itemDetail(item(), 'en-US')).toBe('Home')
    expect(itemDetail(item({ loanId: 'm', loanName: 'Mortgage' }), 'en-US')).toBe(
      'Home, with Mortgage',
    )
    const loan = item({ kind: 'loan', side: 'owed', aprPercent: 6.5 })
    expect(itemDetail(loan, 'en-US')).toBe('Loan at 6.5%')
    expect(itemDetail(item({ kind: 'other' }), 'en-US')).toBe('Something you own')
  })

  it('says when it is hidden from net worth, after its terms', () => {
    expect(itemDetail(item({ inNetWorth: false }), 'en-US')).toBe('Home, hidden from net worth')
    const loan = item({ kind: 'loan', aprPercent: 4, inNetWorth: false })
    expect(itemDetail(loan, 'en-US')).toBe('Loan at 4%, hidden from net worth')
  })

  it("writes a rate as the owner's locale does", () => {
    const loan = item({ kind: 'loan', side: 'owed', aprPercent: 6.5 })
    expect(itemDetail(loan, 'de-DE')).toBe('Loan at 6,5\u00a0%')
  })
})

describe('how old a row is', () => {
  it('says today and yesterday in lower case, and other days as dates', () => {
    expect(updatedWords('2026-11-17', '2026-11-17')).toBe('Updated today')
    expect(updatedWords('2026-11-16', '2026-11-17')).toBe('Updated yesterday')
    expect(updatedWords('2026-11-01', '2026-11-17')).toBe('Updated Sun, Nov 1')
  })

  it('names the year for a day in another year, and says nothing when never entered', () => {
    expect(updatedWords('2025-12-24', '2026-11-17')).toBe('Updated Wed, Dec 24, 2025')
    expect(updatedWords(null, '2026-11-17')).toBeNull()
  })
})

describe('the form text', () => {
  it('is blank for a new thing', () => {
    expect(ownedText()).toEqual({
      name: '',
      amount: '',
      rate: '',
      payment: '',
      loanId: '',
      share: '100',
    })
  })

  it('shows what was entered, in whole units', () => {
    const loan = item({
      kind: 'loan',
      amountCents: 1_250_050,
      aprPercent: 6.5,
      monthlyPaymentCents: 35_000,
    })
    expect(ownedText(loan)).toEqual({
      name: 'House',
      amount: '12500.50',
      rate: '6.5',
      payment: '350',
      loanId: '',
      share: '100',
    })
    expect(ownedText(item({ loanId: 'm' })).loanId).toBe('m')
    expect(ownedText(item({ ownedPercent: 25 })).share).toBe('25')
  })
})

describe('what is owed', () => {
  it('is a loan or a card', () => {
    expect(isOwedKind('loan')).toBe(true)
    expect(isOwedKind('card')).toBe(true)
    expect(isOwedKind('home')).toBe(false)
  })
})

describe('a thing owned with someone else', () => {
  it('says the owner share on its row, and nothing when it is all theirs', () => {
    expect(itemDetail(item({ ownedPercent: 25, yoursCents: 7_500_000 }), 'en-US')).toBe(
      'Home, 25% yours',
    )
    expect(
      itemDetail(item({ ownedPercent: 25, loanName: 'Mortgage', inNetWorth: false }), 'en-US'),
    ).toBe('Home, with Mortgage, 25% yours, hidden from net worth')
    expect(itemDetail(item(), 'en-US')).toBe('Home')
  })
})
