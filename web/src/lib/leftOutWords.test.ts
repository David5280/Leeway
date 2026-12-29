import { describe, expect, it } from 'vitest'
import { leftOutWords } from './leftOutWords'

const loan = (name: string, isLoan = true) => ({ billId: name, name, monthlyCents: 30_000, isLoan })

describe('what a figure leaves out', () => {
  it('names each loan, and says which bills may not be one', () => {
    const [boat, car, bike] = [loan('Boat loan'), loan('Acme Finance', false), loan('Bikes', false)]
    expect(leftOutWords([boat])).toBe('This leaves out what’s left on Boat loan.')
    expect(leftOutWords([car])).toBe(
      'This leaves out what’s left on Acme Finance, if that is a loan.',
    )
    expect(leftOutWords([boat, car, bike])).toBe(
      'This leaves out what’s left on Boat loan, and on Acme Finance and Bikes if those are loans.',
    )
  })

  it('says nothing with nothing left out', () => {
    expect(leftOutWords([])).toBeNull()
  })
})
