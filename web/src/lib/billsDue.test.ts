import { describe, expect, it } from 'vitest'
import { dueWords } from './billsDue'

const bill = { billId: 'bill-phone' }
const card = { billId: null, accountId: 'acct-card' }

describe('dueWords', () => {
  it('names bills, card payments, or both, so a total never hides what it counts', () => {
    expect(dueWords([])).toBe('bills')
    expect(dueWords([bill])).toBe('bills')
    expect(dueWords([card])).toBe('card payments')
    expect(dueWords([bill, card])).toBe('bills and card payments')
  })
})
