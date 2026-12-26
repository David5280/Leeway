import { describe, expect, it } from 'vitest'
import { laterFinishes } from '../src/domain/horizon/laterFinish.js'
import type { DueItem, Stretch } from '../src/domain/horizon/stretches.js'
import type { SplitDebt } from '../src/domain/playbook/split.js'
import { CARD, STORE_CARD } from './fixtures/split.js'

/** A $800 statement free of interest until December 2, with none of it due sooner. */
const FREE: SplitDebt = { ...STORE_CARD, paydownCents: 0, startsCharging: true }

const PAYDAYS = ['2026-11-20', '2026-11-27', '2026-12-04']

/** Today and three weekly paychecks; only what the finishing reads matters here. */
const stretches = (due: DueItem[] = []): Stretch[] =>
  ['2026-11-14', ...PAYDAYS].map((from, index) => ({
    from,
    to: from,
    paid: index > 0,
    startCents: 0,
    due: due.filter((item) => item.date === from),
    everydayCents: 0,
  }))

const minimum = (date: string): DueItem => ({
  name: FREE.name,
  date,
  amountCents: 3_000,
  billId: null,
  accountId: FREE.accountId,
  estimated: false,
})

const finishes = (debts: SplitDebt[], spares: number[], today = 0, due: DueItem[] = []) =>
  laterFinishes({ debts, payoffOrder: 'rate' }, today, stretches(due), [0, ...spares])

describe('laterFinishes', () => {
  it('names the first payday with enough, before the statement is due', () => {
    expect(finishes([FREE], [50_000, 90_000, 0])).toEqual([
      {
        accountId: FREE.accountId,
        name: FREE.name,
        leftCents: 80_000,
        payday: '2026-11-27',
        dueDate: '2026-12-02',
      },
    ])
  })

  it('adds up the paychecks before it, and leaves out one that lands too late', () => {
    expect(finishes([FREE], [40_000, 40_000, 0])[0]?.payday).toBe('2026-11-27')
    expect(finishes([FREE], [40_000, 39_999, 500_000])).toEqual([])
    expect(finishes([{ ...FREE, dueDate: '2026-11-27' }], [0, 500_000, 0])).toEqual([])
  })

  it('counts a minimum already held back for the card toward it', () => {
    const due = [minimum('2026-11-27')]
    expect(finishes([FREE], [0, 77_000, 0], 0, due)[0]?.payday).toBe('2026-11-27')
    expect(finishes([FREE], [0, 76_999, 0], 0, due)).toEqual([])
  })

  it('says nothing of one today clears, or a debt that charges already', () => {
    expect(finishes([FREE], [90_000, 0, 0], 80_000)).toEqual([])
    expect(finishes([CARD], [500_000, 0, 0])).toEqual([])
  })

  it('needs a due date to go by', () => {
    expect(finishes([{ ...FREE, dueDate: null }], [500_000, 0, 0])).toEqual([])
  })

  it('counts no dollar for two statements, and takes the soonest due first', () => {
    const second: SplitDebt = {
      ...FREE,
      accountId: 'card-c',
      name: 'Second',
      dueDate: '2026-11-25',
    }
    const named = (spares: number[]) => finishes([FREE, second], spares).map((one) => one.name)
    expect(named([80_000, 80_000, 0])).toEqual(['Second', FREE.name])
    expect(named([80_000, 79_999, 0])).toEqual(['Second'])
  })
})
