import { describe, expect, it } from 'vitest'
import { EATING_OUT_UP, GROCERIES_DOWN } from '../test/drivers'
import { changeBars, reachOf } from './spendingChange'

describe('changeBars', () => {
  const reach = reachOf([EATING_OUT_UP, GROCERIES_DOWN])

  it('draws every category on the scale of the longest side', () => {
    expect(reach).toBe(12_000)
    expect(changeBars(EATING_OUT_UP, 1, reach)).toEqual([
      { why: 'often', widthPercent: 75 },
      { why: 'price', widthPercent: 25 },
    ])
    expect(changeBars(EATING_OUT_UP, -1, reach)).toEqual([])
  })

  it('reaches both ways when the two parts pull apart', () => {
    expect(changeBars(GROCERIES_DOWN, -1, reach)).toEqual([{ why: 'often', widthPercent: 50 }])
    expect(changeBars(GROCERIES_DOWN, 1, reach).map((one) => one.why)).toEqual(['price'])
  })
})
