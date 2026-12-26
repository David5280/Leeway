import { describe, expect, it } from 'vitest'
import {
  closeOutOf,
  IDEAS,
  LINES,
  OVER_BUDGET,
  PAST_PLAN,
  planOf,
  UNDER_BUDGET,
} from '../../test/playbook'
import { mathSentence } from '../drill'
import { closeOutDrill, planDrill, suggestionsDrill } from './playbook'

const date = (iso: string) => iso
const money = (cents: number) => `$${cents / 100}`

describe('closeOutDrill', () => {
  it('takes what was spent from the budget, and flags a budget that went over', () => {
    const drill = closeOutDrill(closeOutOf(OVER_BUDGET), 'Oct 30 to Nov 12', money)
    expect(drill.figure).toEqual({ cents: 3_600, tone: 'warn' })
    expect(mathSentence(drill.math, money)).toBe(
      'Over budget by $36 = Budgeted $274 minus spent $310',
    )
    expect(drill.items?.rows[1]).toMatchObject({
      label: 'Dining',
      detail: 'Spent $120 of $74',
      value: { cents: -4_600, tone: 'warn' },
    })
  })

  it("takes what was spent from the paycheck's own plan, and lists where it went", () => {
    const drill = closeOutDrill(PAST_PLAN, 'Oct 30 to Nov 12', money)
    expect(mathSentence(drill.math, money)).toBe(
      'Past your plan by $50 = Its plan left to spend $400 minus spent $450',
    )
    expect(drill.items).toMatchObject({
      title: 'Where it went',
      rows: [
        { label: 'Shopping', value: { cents: 42_000 }, to: '/spending/cat-shopping' },
        { label: 'Not sorted yet', value: { cents: 3_000 }, to: undefined },
      ],
    })
  })
})

describe('suggestionsDrill', () => {
  it('shares the leftover out over the ideas, with what is still free', () => {
    const drill = suggestionsDrill(IDEAS, closeOutOf(UNDER_BUDGET).leftoverCents + 1_000, date)
    expect(mathSentence(drill.math, money)).toBe(
      'Still free $10 = Left over $54 minus Emergency fund $30 minus New laptop $14',
    )
    expect(drill.items?.rows[1]?.detail).toBe('A goal still to reach. Due 2027-01-15.')
  })
})

describe('planDrill', () => {
  it('takes bills and set-asides from the paycheck, marking a paid and an overdue bill', () => {
    const overdue = { ...LINES[0]!, overdue: true }
    const drill = planDrill(planOf([overdue, ...LINES.slice(1)]), date)
    expect(drill.figure).toEqual({ cents: 69_000, tone: 'neutral' })
    expect(mathSentence(drill.math, money)).toBe(
      'Left for everyday spending $690 = Paycheck $2100 minus bills this pay period $1260 minus set aside $150',
    )
    expect(drill.items?.rows.map((row) => row.detail)).toEqual([
      'Bill, overdue',
      'Bill, paid, due 2026-11-14',
      'Goal or trip',
      'Yearly cost',
    ])
    expect(drill.items?.rows[0]?.value).toEqual({ cents: 120_000, tone: 'warn' })
    expect(drill.subtitle).toMatch(/^2026-11-13 until payday 2026-11-27\./)
  })

  it('shows a paycheck that does not cover everything in amber', () => {
    const drill = planDrill(planOf(LINES, 100_000), date)
    expect(drill.figure).toEqual({ cents: -41_000, tone: 'warn' })
  })

  it('falls back to safe to spend while pay is unknown, with nothing to list', () => {
    const drill = planDrill(planOf([], null), date)
    expect(drill.figure).toEqual({ cents: 45_000 })
    expect(drill.math.note).toMatch(/Add your pay/)
    expect(drill.items).toBeUndefined()
  })

  it('names what is not known yet in the math while pay is unknown, never safe to spend twice', () => {
    const drill = planDrill(planOf(LINES, null), date)
    expect(mathSentence(drill.math, money)).toBe(
      'Left for everyday spending not known yet = Paycheck not added yet minus bills this pay period $1260 minus set aside $150',
    )
  })
})
