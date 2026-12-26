import { describe, expect, it } from 'vitest'
import { isClose, nextDollarUses } from '../src/domain/horizon/nextDollar.js'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

const FREE: SplitDebt = { ...STORE_CARD, aprBps: 1_999, paydownCents: 0, startsCharging: true }
const LOAN: SplitDebt = { ...CARD, accountId: 'loan', name: 'Car loan', aprBps: 499 }

const uses = (debts: SplitDebt[], employerAddsPercent: number | null = null) =>
  nextDollarUses(debts, { returnPercent: 6, employerAddsPercent })
const kinds = (list: ReturnType<typeof uses>) => list.map((use) => use.kind)

describe('nextDollarUses', () => {
  it('leads with a free statement, then goes by what each earns', () => {
    const list = uses([CARD, LOAN, FREE])
    expect(kinds(list)).toEqual(['free_statement', 'debt', 'invest', 'debt', 'savings'])
    expect(list.map((use) => use.percent)).toEqual([19.99, 24.99, 6, 4.99, 4])
  })

  it('gives investing a range, as it has no sure rate, and nothing else one', () => {
    const list = uses([CARD])
    expect(list.map((use) => use.range)).toEqual([null, { low: 4, high: 8 }, null])
  })

  it('leaves out a debt with no known rate, and one that costs nothing', () => {
    const unknown = { ...CARD, aprBps: null }
    const promotion = { ...CARD, paydownCents: 0, startsCharging: false }
    expect(kinds(uses([unknown, promotion]))).toEqual(['invest', 'savings'])
  })
})

describe('an employer that adds to what the owner puts in', () => {
  it('comes before everything else while there is any left to get, and is never close', () => {
    const list = uses([CARD, FREE], 50)
    expect(kinds(list)).toEqual(['match', 'free_statement', 'debt', 'invest', 'savings'])
    expect(list[0]).toMatchObject({ percent: 50, range: null })
    expect(isClose(uses([CARD], 25))).toBe(false)
  })

  it('is left out with none left, and until the owner says', () => {
    expect(kinds(uses([], 0))).toEqual(['invest', 'savings'])
    expect(kinds(uses([], null))).toEqual(['invest', 'savings'])
  })
})

describe('isClose', () => {
  it('calls two uses within a point of each other a toss-up', () => {
    expect(isClose(uses([{ ...LOAN, aprBps: 699 }]))).toBe(true)
    expect(isClose(uses([CARD]))).toBe(false)
  })

  it('never calls a free statement close, and needs two to compare', () => {
    expect(isClose(uses([{ ...FREE, aprBps: 600 }]))).toBe(false)
    expect(isClose([])).toBe(false)
  })
})
