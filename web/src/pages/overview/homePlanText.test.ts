// The words of Home's paycheck plan: which steps it lists, each in one short
// line with where it stands, and the chosen card plan set against paying only
// the minimums.

import { describe, expect, it } from 'vitest'
import { money as formatMoney } from '../../lib/money'
import { moneyPlan } from '../../test/moneyPlan'
import { planOf, playbookOf, SPLIT } from '../../test/playbook'
import type { TrackedLine } from '../plan/payday/splitText'
import { gainWords, homeSteps, planBars, showsPlan, stepState, stepWords } from './homePlanText'

const money = (cents: number) => `$${cents / 100}`
const date = (iso: string) => `day ${iso.slice(-2)}`
/** To the cent, as for an amount owed or paid. */
const exact = (cents: number) => formatMoney(cents, { currency: 'USD', locale: 'en-US' }, true)
const text = { money, exact }

/** The fixture's line with that label, changed as given. */
const lineOf = (label: string, fields: Partial<TrackedLine> = {}): TrackedLine => ({
  ...SPLIT.lines.find((line) => line.label === label)!,
  ...fields,
})

describe('showsPlan', () => {
  it('draws the plan once there is pay and a split, and not before', () => {
    expect(showsPlan(playbookOf({ split: SPLIT }))).toBe(true)
    expect(showsPlan(playbookOf())).toBe(false)
    expect(showsPlan(playbookOf({ split: SPLIT, plan: planOf(undefined, null) }))).toBe(false)
  })
})

describe('homeSteps', () => {
  it('lists the bills as one, then each card asked for money and the saving, leaving out the limits', () => {
    expect(homeSteps(SPLIT).map((line) => line.label)).toEqual([
      'Bills this paycheck pays',
      'Acme Card',
      'Emergency fund',
    ])
  })
})

describe('stepWords', () => {
  it("says a card's minimum and extra and what the extra saves a month", () => {
    expect(stepWords(lineOf('Acme Card'), text)).toBe(
      '$40.00 minimum plus $160.00 extra, saves about $3 a month in interest.',
    )
  })

  it('says only what the extra saves when no minimum is due', () => {
    expect(stepWords(lineOf('Acme Card', { minimumCents: 0 }), text)).toBe(
      'Saves about $3 a month in interest.',
    )
  })

  it('says only the minimum and extra when the extra saves nothing, as for a statement paid in full', () => {
    expect(stepWords(lineOf('Acme Card', { interestSavedCents: 0 }), text)).toBe(
      '$40.00 minimum plus $160.00 extra.',
    )
  })

  it("keeps the server's reason for a card paying just its minimum, and for every other step", () => {
    const minimum = lineOf('Acme Card', { amountCents: 4_000, interestSavedCents: 0 })
    expect(stepWords(minimum, text)).toBe('Why Acme Card.')
    expect(stepWords(lineOf('Emergency fund'), text)).toBe('Why Emergency fund.')
  })
})

describe('stepState', () => {
  const today = '2026-11-18'
  const state = (line: TrackedLine) => stepState(line, today, text, date)

  it('says a step is paid or done once the banks show it', () => {
    expect(state(lineOf('Phone'))).toBe('Paid')
    expect(state(lineOf('Emergency fund'))).toBe('Done')
  })

  it('says how much has gone toward a step part way done', () => {
    expect(state(lineOf('Acme Card'))).toBe('$50.00 of $200.00 so far')
  })

  it('says when a step is due, and that it was due once the day has passed', () => {
    expect(state(lineOf('Rent'))).toBe('By day 20')
    expect(state(lineOf('Rent', { dueDate: '2026-11-05' }))).toBe('Was due day 05')
  })

  it('says a step with no due date is not done yet', () => {
    expect(state(lineOf('Emergency fund', { done: false, doneCents: 0 }))).toBe('Not yet')
  })
})

describe('planBars', () => {
  it('sets the chosen plan against paying only the minimums, each bar its time against the slowest', () => {
    expect(planBars(moneyPlan(), 'statement', 'en-US')).toEqual([
      {
        cardPlan: 'statement',
        label: 'Your plan',
        share: 6 / 48,
        debtFree: 'Jun 2027',
        interestCents: 25_000,
      },
      {
        cardPlan: 'minimums',
        label: 'Minimums only',
        share: 1,
        debtFree: 'Dec 2030',
        interestCents: 151_000,
      },
    ])
  })

  it('draws one bar when the minimums are the plan', () => {
    expect(planBars(moneyPlan(), 'minimums', 'en-US').map((bar) => bar.label)).toEqual([
      'Your plan',
    ])
  })

  it('says when a plan never clears the cards', () => {
    const plan = moneyPlan()
    plan.options[0]!.outlook = { ...plan.options[0]!.outlook, months: null, debtFreeDate: null }
    const [, minimums] = planBars(plan, 'split', 'en-US')
    expect(minimums).toMatchObject({ debtFree: 'Not in 50 years', share: 1 })
  })
})

describe('gainWords', () => {
  const option = (cardPlan: 'statement' | 'minimums') =>
    moneyPlan().options.find((one) => one.cardPlan === cardPlan)!

  it('says when the cards are clear and how much less interest the plan pays than the minimums', () => {
    expect(gainWords(option('statement'), 'en-US', money)).toBe(
      'Cards paid off Jun 2027, and $1260 less interest than paying minimums.',
    )
  })

  it('says only when the cards are clear for the minimums themselves', () => {
    expect(gainWords(option('minimums'), 'en-US', money)).toBe('Cards paid off Dec 2030.')
  })
})
