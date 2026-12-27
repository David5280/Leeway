import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { exampleHorizon } from '../../test/horizon'
import { changeFrom, extraSteps, putToWork } from './extra'

/** Two cards, the old one still owed on, then a trip, the fund and a roof to save for. */
const plan = () => exampleHorizon().ahead!

const paid = (work: ReturnType<typeof putToWork>) =>
  work.uses.map(({ name, cents }) => [name, cents])

describe('putToWork', () => {
  it('sends it to the debt first, and says what that brings', () => {
    const ahead = plan()
    const work = putToWork(ahead, 100_000)
    expect(work.uses).toEqual([
      { to: 'debt', id: 'old-card', name: 'Old card', cents: 100_000, aprBps: 2800, done: false },
    ])
    expect(work.leftCents).toBe(0)
    const { savedCents, soonerMonths } = changeFrom(ahead.plan, work.ahead)
    expect(savedCents).toBeGreaterThan(0)
    expect(soonerMonths).toBeGreaterThanOrEqual(0)
  })

  it('goes down the goals in order once the debt is gone, and every dollar lands once', () => {
    const ahead = plan()
    const owedCents = ahead.plan.owedByMonth[0]!
    const work = putToWork(ahead, owedCents + 300_000)
    expect(paid(work)).toEqual([
      ['Old card', owedCents],
      ['Lake trip', 240_000],
      ['Emergency fund', 60_000],
    ])
    expect(work.uses.map((use) => use.done)).toEqual([true, true, false])
    expect(work.ahead.doneIn).toMatchObject({ [CARDS]: 0, trip: 0 })
    expect(work.ahead.savedByMonth[0]).toBe(ahead.plan.savedByMonth[0]! + 300_000)
  })

  it('leaves what nothing on the list needs', () => {
    const ahead = plan()
    const needCents = ahead.plan.owedByMonth[0]! + 2_640_000
    expect(putToWork(ahead, needCents + 5_000).leftCents).toBe(5_000)
  })

  it('saves it when the owner pays their cards only the minimum', () => {
    const ahead = plan()
    const work = putToWork({ ...ahead, facts: { ...ahead.facts, minimumsOnly: true } }, 100_000)
    expect(paid(work)).toEqual([['Lake trip', 100_000]])
  })
})

describe('changeFrom', () => {
  it('counts no months when the debt is never gone', () => {
    const { plan: ahead } = plan()
    const never = { ...ahead, doneIn: { ...ahead.doneIn, [CARDS]: null } }
    expect(changeFrom(never, ahead).soonerMonths).toBe(0)
    expect(changeFrom(ahead, never).soonerMonths).toBe(0)
  })
})

describe('extraSteps', () => {
  it('takes each part off the one before, down to nothing', () => {
    const ahead = plan()
    const owedCents = ahead.plan.owedByMonth[0]!
    const steps = extraSteps(putToWork(ahead, owedCents + 100_000), ahead.plan, 20_000)
    expect(steps.map((step) => step.name)).toEqual([
      ...['What comes in', 'For fun', 'Old card', 'Lake trip'],
    ])
    expect(steps[0]!.cents).toBe(owedCents + 120_000)
    expect(steps.at(-1)!.from).toBeCloseTo(0, 10)
    steps.slice(2).forEach((step, i) => expect(step.to).toBe(steps[i + 1]!.from))
    expect(steps[2]!.about).toBe('Paid off, so its 28% a year stops.')
  })

  it('says what each part is for', () => {
    const ahead = plan()
    const about = (extraCents: number) =>
      extraSteps(putToWork(ahead, extraCents), ahead.plan, 0).map((step) => step.about)
    expect(about(100_000)[1]).toBe('Costs you 28% a year.')
    const all = about(ahead.plan.owedByMonth[0]! + 3_000_000)
    expect(all).toContain('Done now.')
    expect(all.at(-1)).toBe('Everything on your list is done, so this can grow.')
  })

  it('says nothing about a rate it does not know, or a goal that moves no date', () => {
    const { plan: ahead } = plan()
    const debt = { to: 'debt' as const, id: 'loan', name: 'Loan', cents: 1_000, aprBps: null }
    const goal = { to: 'goal' as const, id: 'gone', name: 'Gone', cents: 1_000, done: false }
    const steps = extraSteps(
      {
        uses: [{ ...debt, done: false }, { ...debt, name: 'Other loan', done: true }, goal],
        ...{ leftCents: 0, ahead },
      },
      ahead,
      0,
    )
    expect(steps.map((step) => step.about)).toEqual([undefined, undefined, 'Paid off.', undefined])
  })
})
