import { describe, expect, it } from 'vitest'
import { HELM, nextSwing, type Direction } from './helm'

/** A `random` that gives these values in turn. */
function sequence(...values: number[]) {
  let next = 0
  return () => values[next++ % values.length] ?? 0
}

/** A repeatable stand-in for Math.random, so a long run can be checked. */
function seeded(seed: number) {
  let state = seed
  return () => {
    state = (state * 1103515245 + 12345) % 2 ** 31
    return state / 2 ** 31
  }
}

describe('nextSwing', () => {
  it('turns by the smallest amount at the bottom of the range, and rests', () => {
    // 0 picks the smallest turn, and is under the rest chance; 0 rests no time.
    expect(nextSwing(0, 1, sequence(0))).toEqual({ toDeg: 40, ms: 570, restMs: 0 })
  })

  it('turns by nearly the most at the top of the range, without resting', () => {
    expect(nextSwing(0, -1, sequence(0.999))).toEqual({ toDeg: -160, ms: 1230, restMs: 0 })
  })

  it('rests for part of the longest rest when the hands pause', () => {
    // A 100 degree turn, a rest, then half of the longest rest.
    expect(nextSwing(-20, 1, sequence(0.5, 0.1, 0.5))).toEqual({
      toDeg: 80,
      ms: 900,
      restMs: 225,
    })
  })

  it('stops at the wheel stops, and a shorter turn there takes less time', () => {
    expect(nextSwing(150, 1, sequence(0.999)).toDeg).toBe(HELM.stopDeg)
    expect(nextSwing(150, 1, sequence(0.999)).ms).toBe(625)
    expect(nextSwing(-150, -1, sequence(0.999)).toDeg).toBe(-HELM.stopDeg)
  })

  it('steers back and forth by uneven amounts, always inside the stops', () => {
    const random = seeded(7)
    let angle = 0
    let direction: Direction = 1
    const turns = new Set<number>()
    for (let index = 0; index < 500; index++) {
      const swing = nextSwing(angle, direction, random)
      const turned = swing.toDeg - angle
      // Each turn goes the way it was asked, then the next goes back.
      expect(Math.sign(turned)).toBe(direction)
      expect(Math.abs(swing.toDeg)).toBeLessThanOrEqual(HELM.stopDeg)
      expect(Math.abs(turned)).toBeLessThanOrEqual(HELM.maxTurnDeg)
      expect(swing.restMs).toBeLessThanOrEqual(HELM.maxRestMs)
      turns.add(Math.abs(turned))
      angle = swing.toDeg
      direction = direction === 1 ? -1 : 1
    }
    // Not a metronome: the turns come in many sizes.
    expect(turns.size).toBeGreaterThan(50)
  })
})
