// What is set aside each paycheck, as the paycheck plan and the goals lead say it.

import { describe, expect, it } from 'vitest'
import { planOf } from '../../../test/playbook'
import { setAsideLines, setAsideUnit } from './setAside'

describe('set-aside words', () => {
  it('keeps only what is set aside, leaving the bills out', () => {
    expect(setAsideLines(planOf()).map((line) => line.name)).toEqual([
      'New laptop',
      'Car insurance',
    ])
  })

  it('counts each paycheck once pay is known, and each budget period before', () => {
    expect(setAsideUnit(planOf(), 'month')).toBe('paycheck')
    expect(setAsideUnit(planOf(undefined, null), 'month')).toBe('month')
  })
})
