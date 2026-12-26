import { describe, expect, it } from 'vitest'
import { exampleHorizon } from '../../test/horizon'
import { aMonth, withFreed } from './freedMonth'

describe('aMonth', () => {
  it('spreads an amount over an average month', () => {
    expect(aMonth(14_000, 14)).toBe(30_438)
  })
})

describe('withFreed', () => {
  it('frees that much more each month, now and once the list is done, beside the same plan', () => {
    const horizon = exampleHorizon()
    const freed = withFreed(horizon, 5_000)
    expect(freed.ahead!.facts.monthlyCents).toBe(horizon.ahead!.facts.monthlyCents + 5_000)
    expect(freed.later!.monthlyCents).toBe(horizon.later!.monthlyCents + 5_000)
    expect(freed.ahead!.plan).toBe(horizon.ahead!.plan)
  })

  it('leaves out what is not known', () => {
    const unknown = { ...exampleHorizon(), ahead: null, later: null }
    expect(withFreed(unknown, 5_000)).toMatchObject({ ahead: null, later: null })
  })
})
