import { describe, expect, it } from 'vitest'
import { retirementOf } from '../test/planning'
import { changesTo, leadsTo } from './whereItLeads'

const facts = (birthYear: number | null = 1986, returnPercent = 6) =>
  retirementOf({ retirementCents: 4_000_000 }, { birthYear, returnPercent }).plan.facts

describe('leadsTo', () => {
  it('is the server’s own projection, and says what more would add', () => {
    const now = leadsTo(facts(), 0)!
    const { projection } = retirementOf({ retirementCents: 4_000_000 }, { birthYear: 1986 }).plan
    expect(now).toMatchObject({
      ...{ atAge: 65, savingsAtRetirement: projection!.savingsAtRetirement, addsCents: 0 },
      monthlyCents: projection!.income.savings.mid,
    })
    const more = leadsTo(facts(), 10_000)!
    expect(more.addsCents).toBe(more.savingsAtRetirement.mid - now.savingsAtRetirement.mid)
    // $100 a month for 25 years is $30,000 before it grows.
    expect(more.addsCents).toBeGreaterThan(3_000_000)
  })

  it('has nothing to say without an age', () => {
    expect(leadsTo(facts(null), 0)).toBeNull()
    expect(changesTo(facts(null), 1)).toEqual([])
  })
})

describe('changesTo', () => {
  it('puts what would add the most first', () => {
    expect(changesTo(facts(), 1).map(({ kind }) => kind)).toEqual(['more', 'later', 'freed'])
    expect(changesTo(facts(), 90_000_000)[0]).toEqual({ kind: 'freed', addsCents: 90_000_000 })
  })

  it('leaves out what would add nothing', () => {
    // Returns below inflation, so waiting only shrinks what is there.
    expect(changesTo(facts(1986, 1), 0).map(({ kind }) => kind)).toEqual(['more'])
  })
})
