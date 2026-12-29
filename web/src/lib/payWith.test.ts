import { describe, expect, it } from 'vitest'
import { payWith } from '../test/payWith'
import { freeWays, payWithWords } from './payWith'

describe('freeWays', () => {
  const [everyday] = payWith().free
  it('lists the free ways to pay in words', () => {
    expect(freeWays(payWith())).toBe('Everyday card or checking')
    expect(freeWays(payWith({ free: [everyday!, { ...everyday!, name: 'Beta' }] }))).toBe(
      'Everyday card, Beta or checking',
    )
    expect(freeWays(payWith({ free: [] }))).toBe('checking')
    expect(freeWays(payWith({ free: [], checking: false }))).toBeNull()
  })
})

describe('payWithWords', () => {
  it('says what to use, or that no way is free', () => {
    expect(payWithWords(payWith())).toBe('Use Everyday card or checking for now')
    expect(payWithWords(payWith({ free: [], checking: false }))).toBe(
      'Every card you have charges from day one',
    )
  })
})
