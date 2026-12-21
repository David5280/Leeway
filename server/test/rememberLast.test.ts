// Slow, pure work remembered while its input stays the same (lib/rememberLast.ts).

import { describe, expect, it, vi } from 'vitest'
import { rememberLast } from '../src/lib/rememberLast.js'

const total = (amounts: number[]) => ({ cents: amounts.reduce((sum, each) => sum + each, 0) })

describe('rememberLast', () => {
  it('does the work once while the input reads the same, even as a new object', () => {
    const work = vi.fn(total)
    const remembered = rememberLast(work)
    expect(remembered([100, 200])).toEqual({ cents: 300 })
    expect(remembered([100, 200])).toEqual({ cents: 300 })
    expect(work).toHaveBeenCalledTimes(1)
  })

  it('does it again the moment the input changes, and keeps only the last answer', () => {
    const work = vi.fn(total)
    const remembered = rememberLast(work)
    remembered([100])
    expect(remembered([100, 1])).toEqual({ cents: 101 })
    expect(remembered([100])).toEqual({ cents: 100 })
    expect(work).toHaveBeenCalledTimes(3)
  })

  it('hands out an answer no reader can change for the next', () => {
    const remembered = rememberLast((name: string) => ({ name, days: [{ day: 1 }] }))
    const answer = remembered('pay')
    expect(() => answer.days.push({ day: 2 })).toThrow(TypeError)
    expect(() => (answer.days[0]!.day = 9)).toThrow(TypeError)
    expect(remembered('pay')).toEqual({ name: 'pay', days: [{ day: 1 }] })
  })

  it('remembers nothing when the work fails, so the next read tries again', () => {
    const work = vi
      .fn<(input: number) => number>()
      .mockImplementationOnce(() => {
        throw new Error('no')
      })
      .mockReturnValue(5)
    const remembered = rememberLast(work)
    expect(() => remembered(1)).toThrow('no')
    expect(remembered(1)).toBe(5)
  })
})
