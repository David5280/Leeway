// The paycheck split's words and its drill-down: each job's share, how far
// each step has got, and the math from the paycheck to every dollar's job.

import { describe, expect, it } from 'vitest'
import { splitDrill } from '../../../lib/drills/split'
import { SPLIT } from '../../../test/playbook'
import {
  isOver,
  isStep,
  jobTotals,
  lineName,
  lineReason,
  progressPercent,
  progressWords,
  stepsDone,
  type TrackedLine,
} from './splitText'

const money = (cents: number) => `$${cents / 100}`
const date = (iso: string) => `day ${iso.slice(-2)}`

/** The fixture's line with that label, changed as given. */
const lineOf = (label: string, fields: Partial<TrackedLine> = {}): TrackedLine => ({
  ...SPLIT.lines.find((line) => line.label === label)!,
  ...fields,
})

describe('jobTotals', () => {
  it('totals each job in order and leaves out jobs with nothing in them', () => {
    expect(jobTotals(SPLIT)).toEqual([
      { job: 'bills', cents: 126_000 },
      { job: 'debt', cents: 20_000 },
      { job: 'everyday', cents: 50_000 },
      { job: 'saving', cents: 14_000 },
    ])
    expect(jobTotals({ ...SPLIT, lines: [lineOf('Rent')] })).toEqual([
      { job: 'bills', cents: 120_000 },
    ])
  })
})

describe('steps', () => {
  it('counts every line but everyday spending and lines that ask for nothing', () => {
    expect(stepsDone(SPLIT)).toEqual({ done: 2, of: 4 })
    expect(isStep(lineOf('Everyday spending'))).toBe(false)
    expect(isStep(lineOf('Emergency fund', { amountCents: 0 }))).toBe(false)
  })
})

describe('lineReason', () => {
  it('adds the due date when the line has one', () => {
    expect(lineReason(lineOf('Rent'), date)).toBe('Why Rent. Due day 20.')
    expect(lineReason(lineOf('Emergency fund'), date)).toBe('Why Emergency fund.')
  })
})

describe('progressWords and progressPercent', () => {
  it('says a bill is paid and any other step done', () => {
    expect(progressWords(lineOf('Phone'), money)).toBe('Paid')
    expect(progressWords(lineOf('Emergency fund'), money)).toBe('Done')
  })

  it('says how far a step has got, or that nothing has gone toward it yet', () => {
    expect(progressWords(lineOf('Acme Card'), money)).toBe('$50 of $200 so far')
    expect(progressPercent(lineOf('Acme Card'))).toBe(25)
    expect(progressWords(lineOf('Rent'), money)).toBe('Not yet')
    expect(progressPercent(lineOf('Rent'))).toBe(0)
  })

  it('shows everyday spending so far, and how far over once it runs past', () => {
    const everyday = lineOf('Everyday spending')
    expect(progressWords(everyday, money)).toBe('$310 spent so far')
    expect(isOver(everyday)).toBe(false)
    const over = lineOf('Everyday spending', { doneCents: 56_000 })
    expect(isOver(over)).toBe(true)
    expect(progressWords(over, money)).toBe('$60 past your usual so far')
    expect(progressPercent(over)).toBe(100)
  })

  it('fills a line that asks for nothing only once something went toward it', () => {
    expect(progressPercent(lineOf('Rent', { amountCents: 0 }))).toBe(0)
    expect(progressPercent(lineOf('Everyday spending', { amountCents: 0 }))).toBe(100)
  })

  it('names everyday spending for the usual, and every other line by its own name', () => {
    expect(lineName(lineOf('Everyday spending'))).toBe('Your usual spending')
    expect(lineName(lineOf('Rent'))).toBe('Rent')
  })
})

describe('splitDrill', () => {
  it('takes each job from the paycheck, leaving no dollar without a job', () => {
    const drill = splitDrill(SPLIT, money, date)
    expect(drill.subtitle).toMatch(/^day 13 until payday day 27\. Suggestions only/)
    expect(drill.math.terms.map((term) => [term.label, term.op])).toEqual([
      ['Paycheck', undefined],
      ['bills', 'minus'],
      ['cards and loans', 'minus'],
      ['usual spending', 'minus'],
      ['saving', 'minus'],
    ])
    expect(drill.math.result).toEqual({ label: 'Left without a job', value: { cents: 0 } })
  })

  it('says how far short the paycheck falls when the musts outrun it, adding up', () => {
    const drill = splitDrill({ ...SPLIT, shortCents: 9_000 }, money, date)
    expect(drill.math.terms.map((term) => [term.op, term.value])).toEqual([
      [undefined, { cents: 219_000 }],
      ['minus', { cents: 210_000, tone: 'in' }],
    ])
    expect(drill.math.result).toEqual({
      label: 'Short by',
      value: { cents: 9_000, tone: 'warn' },
    })
  })

  it('lists every step with how far it got, green once done and amber when over', () => {
    const over = {
      ...SPLIT,
      lines: [...SPLIT.lines.slice(0, 3), lineOf('Everyday spending', { doneCents: 56_000 })],
    }
    const rows = splitDrill(over, money, date).items!.rows
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      ['Rent', { cents: 120_000, tone: 'neutral' }],
      ['Phone', { cents: 6_000, tone: 'in' }],
      ['Acme Card', { cents: 20_000, tone: 'neutral' }],
      ['Your usual spending', { cents: 50_000, tone: 'warn' }],
    ])
    expect(rows[2]!.detail).toBe('$50 of $200 so far. Why Acme Card. Due day 24.')
  })
})
