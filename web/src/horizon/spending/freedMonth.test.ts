import { describe, expect, it } from 'vitest'
import { exampleHorizon, usualLeaving } from '../../test/horizon'
import { withFreed } from './freedMonth'

describe('withFreed', () => {
  it('frees that much more each month, now and once the list is done, beside the same plan', () => {
    const horizon = exampleHorizon()
    const freed = withFreed(horizon, 5_000)
    expect(freed.ahead!.facts.monthlyCents).toBe(horizon.ahead!.facts.monthlyCents + 5_000)
    expect(freed.later!.monthlyCents).toBe(horizon.later!.monthlyCents + 5_000)
    expect(freed.ahead!.plan).toBe(horizon.ahead!.plan)
  })

  it('frees it from a usual month too', () => {
    const { ahead, ...rest } = exampleHorizon()
    const usual = usualLeaving(60_000)
    const freed = withFreed({ ...rest, ahead: { ...ahead!, usual } }, 5_000)
    expect(freed.ahead!.usual).toEqual(usualLeaving(65_000))
  })

  it('leaves out what is not known', () => {
    const unknown = { ...exampleHorizon(), ahead: null, later: null }
    expect(withFreed(unknown, 5_000)).toMatchObject({ ahead: null, later: null })
  })
})
