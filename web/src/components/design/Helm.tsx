// Leeway's wheel, steered back and forth while something loads, like a ship's
// helm in a helmsman's hands. Each turn is chained to the last as it ends.
// With less motion asked for, or no way to animate, the wheel stands still.

import { useEffect, useRef } from 'react'
import { HELM_EASING, nextSwing, type Direction } from '../../lib/helm'
import { useReducedMotion } from '../../lib/motion'
import { Logo } from '../Logo'

export function Helm({ size = 20 }: { size?: number }) {
  const reduced = useReducedMotion()
  const wheel = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const element = wheel.current
    if (reduced || !element || typeof element.animate !== 'function') return
    let angle = 0
    // Which way the first turn goes is a coin toss, then it alternates.
    let direction: Direction = Math.random() < 0.5 ? 1 : -1
    // The turn under way; the first starts at once, below.
    let turning: Animation

    const steer = () => {
      const swing = nextSwing(angle, direction, Math.random)
      turning = element.animate(
        [{ transform: `rotate(${angle}deg)` }, { transform: `rotate(${swing.toDeg}deg)` }],
        { duration: swing.ms, delay: swing.restMs, easing: HELM_EASING, fill: 'forwards' },
      )
      turning.onfinish = steer
      angle = swing.toDeg
      direction = direction === 1 ? -1 : 1
    }
    steer()

    return () => {
      // Stop the chain first, so cancelling does not start another turn.
      turning.onfinish = null
      turning.cancel()
    }
  }, [reduced])

  return (
    <span ref={wheel} className="helm" aria-hidden="true">
      <Logo size={size} />
    </span>
  )
}
