import { describe, expect, it } from 'vitest'
import { SPLIT } from '../../test/playbook'
import { paycheckStanding, toGo } from './paycheck'

const [rent, phone, card] = SPLIT.lines

describe('toGo', () => {
  it('is what a line still asks for', () => {
    expect(toGo(card!)).toBe(15_000)
    expect(toGo(phone!)).toBe(0)
  })

  it('is nothing once more than asked is in', () => {
    expect(toGo({ ...rent!, doneCents: 130_000 })).toBe(0)
  })
})

describe('paycheckStanding', () => {
  it('counts the steps, what is sent, what is left to send and to spend, and what is next', () => {
    expect(paycheckStanding(SPLIT)).toEqual({
      done: 2,
      of: 4,
      toGoCents: 135_000,
      // The phone, $50 of the card and the emergency fund.
      sentCents: 25_000,
      leftToSpendCents: 19_000,
      nextDue: rent,
    })
  })

  it('names nothing next when what is left has no date', () => {
    const lines = SPLIT.lines.map((line) => ({ ...line, dueDate: null }))
    expect(paycheckStanding({ ...SPLIT, lines }).nextDue).toBeNull()
  })
})
