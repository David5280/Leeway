// When money sent to an account Leeway cannot see has plainly stopped.

import { describe, expect, it } from 'vitest'
import { wentQuiet } from '../src/domain/sentAway.js'
import { addDays } from '../src/lib/dates.js'

const FIRST = '2026-08-03'
/** Days so many apart, one after another. */
const every = (...gaps: number[]) =>
  gaps.reduce((days, gap) => [...days, addDays(days.at(-1)!, gap)], [FIRST])

describe('wentQuiet', () => {
  it.each<[string, string[], number, boolean]>([
    ['weekly, a month without one', every(7, 7, 7), 35, false],
    ['weekly, longer than that', every(7, 7, 7), 36, true],
    ['monthly, a skipped month', every(30, 31), 60, false],
    ['monthly, two skipped', every(30, 30), 61, true],
    ['now and then, by the usual gap and not the longest', every(12, 70, 12, 12), 36, true],
    ['only once, however long ago', every(), 90, false],
    ['never', [], 90, false],
  ])('reads %s', (_, days, quietDays, stopped) => {
    expect(wentQuiet(days, addDays(days.at(-1) ?? FIRST, quietDays))).toBe(stopped)
  })
})
