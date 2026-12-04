// How the loading wheel moves: like a helmsman steering, it swings one way,
// then back the other, never by the same amount twice, and never past the
// wheel's stops. A bigger turn takes longer, and now and then the hands rest.

/** The limits of the steering, in degrees and milliseconds. */
export const HELM = {
  /** How far the wheel can turn either way from centre before it stops. */
  stopDeg: 200,
  /** The smallest and largest single turn of the wheel. */
  minTurnDeg: 40,
  maxTurnDeg: 160,
  /** Every turn takes at least this long, and this much more per degree. */
  baseMs: 350,
  msPerDeg: 5.5,
  /** How often the hands rest between turns, and for how long at most. */
  restChance: 0.35,
  maxRestMs: 450,
} as const

/** A heavy wheel gathers speed, then is caught and slowed by hand. */
export const HELM_EASING = 'cubic-bezier(0.45, 0, 0.25, 1)'

export type Direction = 1 | -1

/** One turn of the wheel: where it ends, how long it takes, and the rest before it. */
export interface Swing {
  toDeg: number
  ms: number
  restMs: number
}

/**
 * The next turn from `fromDeg` in `direction` (1 clockwise, -1 back), its size
 * picked by `random` (0 to 1, as Math.random gives) and held inside the stops.
 */
export function nextSwing(fromDeg: number, direction: Direction, random: () => number): Swing {
  const turn = HELM.minTurnDeg + random() * (HELM.maxTurnDeg - HELM.minTurnDeg)
  const toDeg = Math.round(
    Math.min(HELM.stopDeg, Math.max(-HELM.stopDeg, fromDeg + direction * turn)),
  )
  const rests = random() < HELM.restChance
  return {
    toDeg,
    ms: Math.round(HELM.baseMs + Math.abs(toDeg - fromDeg) * HELM.msPerDeg),
    restMs: rests ? Math.round(random() * HELM.maxRestMs) : 0,
  }
}
