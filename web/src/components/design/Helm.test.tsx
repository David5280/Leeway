import { render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { HELM_EASING } from '../../lib/helm'
import { Loading } from '../ui'
import { Helm } from './Helm'

/** A device that does not ask for less motion. */
function allowMotion() {
  vi.stubGlobal('matchMedia', () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }))
}

/** Stands in for the browser's animate(), keeping each turn it was asked for. */
function fakeAnimate() {
  const turns: {
    keyframes: Keyframe[]
    options: KeyframeAnimationOptions
    animation: Animation
  }[] = []
  const animate = vi.fn((keyframes: Keyframe[], options: KeyframeAnimationOptions) => {
    const animation = { onfinish: null, cancel: vi.fn() } as unknown as Animation
    turns.push({ keyframes, options, animation })
    return animation
  })
  Object.defineProperty(HTMLElement.prototype, 'animate', { value: animate, configurable: true })
  /** The nth turn asked for, which must have been. */
  return (index: number) => {
    const turn = turns[index]
    if (!turn) throw new Error(`No turn ${index}; ${turns.length} so far`)
    return turn
  }
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  delete (HTMLElement.prototype as { animate?: unknown }).animate
})

describe('Helm', () => {
  it('stands still when less motion is asked for', () => {
    const turn = fakeAnimate()
    const { container } = render(<Helm />)
    expect(container.querySelector('.helm svg')).toHaveAttribute('width', '20')
    expect(() => turn(0)).toThrow('No turn 0')
  })

  it('stands still where the browser cannot animate', () => {
    allowMotion()
    const { container } = render(<Helm size={16} />)
    expect(container.querySelector('.helm svg')).toHaveAttribute('width', '16')
  })

  it('steers one way, then back the other, each turn starting where the last ended', () => {
    allowMotion()
    // 0.2: the first turn goes clockwise, by 64 degrees, after a 90ms rest.
    vi.spyOn(Math, 'random').mockReturnValue(0.2)
    const turn = fakeAnimate()
    const { unmount } = render(<Helm />)

    expect(() => turn(1)).toThrow('No turn 1; 1 so far')
    expect(turn(0).keyframes).toEqual([
      { transform: 'rotate(0deg)' },
      { transform: 'rotate(64deg)' },
    ])
    expect(turn(0).options).toEqual({
      duration: 702,
      delay: 90,
      easing: HELM_EASING,
      fill: 'forwards',
    })

    // When a turn ends the next begins, back the other way.
    turn(0).animation.onfinish?.call(turn(0).animation, {} as AnimationPlaybackEvent)
    expect(() => turn(2)).toThrow('2 so far')
    expect(turn(1).keyframes).toEqual([
      { transform: 'rotate(64deg)' },
      { transform: 'rotate(0deg)' },
    ])

    // Leaving stops the wheel, and no further turn is chained on.
    unmount()
    expect(turn(1).animation.cancel).toHaveBeenCalled()
    expect(turn(1).animation.onfinish).toBeNull()
  })

  it('is the wheel beside every loading message, hidden from screen readers', () => {
    render(<Loading label="Loading bills" />)
    const status = screen.getByRole('status')
    expect(status).toHaveTextContent('Loading bills')
    expect(status.querySelector('.helm')).toHaveAttribute('aria-hidden', 'true')
  })
})
