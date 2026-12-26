// The paycheck split's words and its drill-down: each job's share, how far
// each step has got, what is left of essentials and fun money a day, each
// card plan in words, and the math from the paycheck to every dollar's job.

import { describe, expect, it } from 'vitest'
import { splitDrill } from '../../../lib/drills/split'
import { money as formatMoney } from '../../../lib/money'
import { SPLIT } from '../../../test/playbook'
import {
  carriedLabel,
  cardInterest,
  cardInterestWords,
  cardPlanWords,
  isOver,
  isStep,
  jobTotals,
  linePrecision,
  lineReason,
  moneyToPlan,
  progressPercent,
  progressWords,
  stepReason,
  stepsDone,
  type TrackedLine,
  withBillsAsOne,
} from './splitText'

const money = (cents: number) => `$${cents / 100}`
const date = (iso: string) => `day ${iso.slice(-2)}`
/** To the cent, as for an amount owed or paid. */
const exact = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' }, true)
const text = { money, exact }
const words = { ...text, date, days: 10 }

/** The fixture's line with that label, changed as given. */
const lineOf = (label: string, fields: Partial<TrackedLine> = {}): TrackedLine => ({
  ...SPLIT.lines.find((line) => line.label === label)!,
  ...fields,
})

describe('withBillsAsOne', () => {
  const kinds = (lines: TrackedLine[]) => lines.map((line) => line.kind)

  it('folds every bill into one line where the first bill was', () => {
    const folded = withBillsAsOne(SPLIT)
    expect(kinds(folded.lines)).toEqual(['bill', ...kinds(SPLIT.lines).filter((k) => k !== 'bill')])
    expect(folded.lines[0]).toMatchObject({
      kind: 'bill',
      label: 'Bills this paycheck pays',
      reason: '2 bills, each listed under Spending.',
      amountCents: 126_000,
      doneCents: 6_000,
      done: false,
      dueDate: null,
    })
    // The paycheck's jobs add up the same either way.
    expect(jobTotals(folded)).toEqual(jobTotals(SPLIT))
  })

  it('keeps the line in place when other lines come before the bills', () => {
    const debt = lineOf('Acme Card')
    const lines = [debt, lineOf('Rent'), lineOf('Phone')]
    expect(withBillsAsOne({ ...SPLIT, lines }).lines.map((line) => line.label)).toEqual([
      'Acme Card',
      'Bills this paycheck pays',
    ])
  })

  it('is done once every bill is paid, and says one bill as one', () => {
    const paid = withBillsAsOne({ ...SPLIT, lines: [lineOf('Phone')] }).lines[0]!
    expect(paid).toMatchObject({ done: true, doneCents: 6_000 })
    expect(paid.reason).toBe('One bill, listed under Spending.')
  })

  it('is never done when the bills ask for nothing', () => {
    const nothing = lineOf('Rent', { amountCents: 0, doneCents: 0, done: false })
    expect(withBillsAsOne({ ...SPLIT, lines: [nothing] }).lines[0]!.done).toBe(false)
  })

  it('leaves a split without bills as it is', () => {
    const lines = SPLIT.lines.filter((line) => line.kind !== 'bill')
    const split = { ...SPLIT, lines }
    expect(withBillsAsOne(split)).toBe(split)
  })
})

describe('jobTotals', () => {
  it('totals each job in order and leaves out jobs with nothing in them', () => {
    expect(jobTotals(SPLIT)).toEqual([
      { job: 'bills', cents: 126_000 },
      { job: 'debt', cents: 20_000 },
      { job: 'essentials', cents: 40_000 },
      { job: 'fun', cents: 10_000 },
      { job: 'saving', cents: 14_000 },
    ])
    expect(jobTotals({ ...SPLIT, lines: [lineOf('Rent')] })).toEqual([
      { job: 'bills', cents: 120_000 },
    ])
  })
})

describe('steps', () => {
  it('counts every line but essentials, fun money and lines that ask for nothing', () => {
    expect(stepsDone(SPLIT)).toEqual({ done: 2, of: 4 })
    expect(isStep(lineOf('Essentials'))).toBe(false)
    expect(isStep(lineOf('Fun money'))).toBe(false)
    expect(isStep(lineOf('Store Card'))).toBe(false)
  })

  it('never asks for money kept for a later paycheck, which only stays where it is', () => {
    const kept = lineOf('Rent', { kind: 'next_bills', dueDate: null, forPayday: '2026-12-11' })
    expect(isStep(kept)).toBe(false)
    expect(progressWords(kept, text, 5)).toBe('Stays in checking')
    expect(lineReason(kept, date, text)).toBe('Why Rent. It is for your day 11 paycheck.')
    expect(stepReason(kept, date)).toBe('Why Rent. It is for your day 11 paycheck.')
  })

  it('shows a bill or a card payment to the cent, and the rest of the plan in whole units', () => {
    expect(linePrecision(lineOf('Rent'))).toBe('cents')
    expect(linePrecision(lineOf('Acme Card'))).toBe('cents')
    expect(linePrecision(lineOf('Essentials'))).toBe('whole')
    expect(linePrecision(lineOf('Fun money'))).toBe('whole')
    expect(linePrecision(lineOf('Emergency fund'))).toBe('whole')
  })
})

describe('lineReason', () => {
  it('adds the due date when the line has one', () => {
    expect(lineReason(lineOf('Rent'), date, text)).toBe('Why Rent. Due day 20.')
    expect(lineReason(lineOf('Emergency fund'), date, text)).toBe('Why Emergency fund.')
  })

  it("adds a card's minimum and extra, what it costs in interest and what the extra saves", () => {
    expect(lineReason(lineOf('Acme Card'), date, text)).toBe(
      'Why Acme Card. $40.00 minimum plus $160.00 extra. About $40 a month in interest, and this saves about $3 of it. Due day 24.',
    )
    expect(lineReason(lineOf('Store Card'), date, text)).toBe('Why Store Card. Due day 02.')
    const minimumOnly = lineOf('Acme Card', { amountCents: 4_000, interestSavedCents: 0 })
    expect(lineReason(minimumOnly, date, text)).toBe(
      'Why Acme Card. About $40 a month in interest. Due day 24.',
    )
    const noInterest = lineOf('Acme Card', { interestCents: 0, interestSavedCents: 0 })
    expect(lineReason(noInterest, date, text)).toBe(
      'Why Acme Card. $40.00 minimum plus $160.00 extra. Due day 24.',
    )
  })
})

describe('cardInterest and cardInterestWords', () => {
  it('adds up what the cards cost a month and what the extra saves', () => {
    const interest = cardInterest(SPLIT)
    expect(interest).toEqual({ costCents: 4_000, savedCents: 300 })
    expect(cardInterestWords(interest, money)).toBe(
      "Carrying these balances costs about $40 a month in interest. This paycheck's extra saves about $3 of it.",
    )
  })

  it('says what brings it down when the paycheck pays only minimums', () => {
    expect(cardInterestWords({ costCents: 16_400, savedCents: 0 }, money)).toBe(
      'Carrying these balances costs about $164 a month in interest. Anything past the minimums brings that down.',
    )
  })
})

describe('progressWords and progressPercent', () => {
  it('says a bill is paid and any other step done', () => {
    expect(progressWords(lineOf('Phone'), text, 10)).toBe('Paid')
    expect(progressWords(lineOf('Emergency fund'), text, 10)).toBe('Done')
  })

  it('says how far a step has got, or that nothing has gone toward it yet', () => {
    expect(progressWords(lineOf('Acme Card'), text, 10)).toBe('$50.00 of $200.00 so far')
    expect(progressPercent(lineOf('Acme Card'))).toBe(25)
    expect(progressWords(lineOf('Rent'), text, 10)).toBe('Not yet')
    expect(progressPercent(lineOf('Rent'))).toBe(0)
  })

  it('says nothing about a line that asks for nothing', () => {
    expect(progressWords(lineOf('Store Card'), text, 10)).toBe('')
  })

  it('shows what is left of essentials and fun money a day, and how far over once past', () => {
    expect(progressWords(lineOf('Essentials'), text, 10)).toBe(
      '$150 left, about $15 a day until payday',
    )
    expect(progressWords(lineOf('Fun money'), text, 10)).toBe(
      '$40 left, about $4 a day until payday',
    )
    expect(isOver(lineOf('Fun money'))).toBe(false)
    const over = lineOf('Fun money', { doneCents: 16_000 })
    expect(isOver(over)).toBe(true)
    expect(progressWords(over, text, 10)).toBe('$60 past it so far')
    expect(progressPercent(over)).toBe(100)
  })

  it('fills a line that asks for nothing only once something went toward it', () => {
    expect(progressPercent(lineOf('Rent', { amountCents: 0 }))).toBe(0)
    expect(progressPercent(lineOf('Essentials', { amountCents: 0 }))).toBe(100)
  })
})

describe('cardPlanWords', () => {
  it('says what each card plan does', () => {
    expect(cardPlanWords('split')).toMatch(/until the fund is full/)
    expect(cardPlanWords('statement')).toMatch(/Statement balances are paid first/)
    expect(cardPlanWords('minimums')).toMatch(/only their minimums/)
  })
})

describe('splitDrill', () => {
  it('takes each job from the paycheck, leaving no dollar without a job', () => {
    const drill = splitDrill(SPLIT, words)
    expect(drill.subtitle).toMatch(/^day 13 until payday day 27\. Suggestions only/)
    expect(drill.math.terms.map((term) => [term.label, term.op])).toEqual([
      ['Paycheck', undefined],
      ['bills', 'minus'],
      ['cards', 'minus'],
      ['essentials', 'minus'],
      ['fun money', 'minus'],
      ['saving', 'minus'],
    ])
    expect(drill.math.result).toEqual({ label: 'Left without a job', value: { cents: 0 } })
    expect(drill.math.note).toMatch(/fun money and set-asides\. What's left is shared/)
  })

  it('says how far short the paycheck falls when the musts outrun it, adding up', () => {
    const drill = splitDrill({ ...SPLIT, shortCents: 9_000 }, words)
    expect(drill.math.terms.map((term) => [term.op, term.value])).toEqual([
      [undefined, { cents: 219_000 }],
      ['minus', { cents: 210_000, tone: 'in' }],
    ])
    expect(drill.math.result).toEqual({
      label: 'Short by',
      value: { cents: 9_000, tone: 'warn' },
    })
  })

  it('adds the cash already in checking to the paycheck, or takes off an overdraft', () => {
    const carried = splitDrill({ ...SPLIT, carriedCents: 50_000 }, words)
    expect(carried.figure).toEqual({ cents: 260_000, tone: 'in' })
    expect(carried.math.terms.slice(0, 2).map((term) => [term.label, term.op, term.value])).toEqual(
      [
        ['Paycheck', undefined, { cents: 210_000, tone: 'in' }],
        ['already in checking', 'plus', { cents: 50_000 }],
      ],
    )
    const overdrawn = splitDrill({ ...SPLIT, carriedCents: -5_000, shortCents: 9_000 }, words)
    expect(overdrawn.math.terms.map((term) => [term.op, term.value])).toEqual([
      [undefined, { cents: 214_000 }],
      ['minus', { cents: 205_000, tone: 'in' }],
    ])
  })

  it('lists every step with how far it got, green once done and amber when over', () => {
    const over = {
      ...SPLIT,
      lines: [...SPLIT.lines.slice(0, 4), lineOf('Fun money', { doneCents: 16_000 })],
    }
    const rows = splitDrill(over, words).items!.rows
    expect(rows.map((row) => [row.label, row.value])).toEqual([
      ['Rent', { cents: 120_000, tone: 'neutral', precision: 'cents' }],
      ['Phone', { cents: 6_000, tone: 'in', precision: 'cents' }],
      ['Acme Card', { cents: 20_000, tone: 'neutral', precision: 'cents' }],
      ['Store Card', { cents: 0, tone: 'neutral', precision: 'cents' }],
      ['Fun money', { cents: 10_000, tone: 'warn', precision: 'whole' }],
    ])
    expect(rows[3]!.detail).toBe('Why Store Card. Due day 02.')
    expect(rows[2]!.detail).toMatch(/^\$50\.00 of \$200\.00 so far\. Why Acme Card\./)
  })
})

describe('moneyToPlan and carriedLabel', () => {
  it('plans the paycheck with what checking holds, or less what it is overdrawn', () => {
    expect(moneyToPlan({ paycheckCents: 210_000, carriedCents: 50_000 })).toBe(260_000)
    expect(moneyToPlan({ paycheckCents: 210_000, carriedCents: -5_000 })).toBe(205_000)
    expect(carriedLabel(50_000)).toBe('already in checking')
    expect(carriedLabel(-5_000)).toBe('checking is overdrawn')
  })
})
