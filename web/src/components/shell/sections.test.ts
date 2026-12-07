// A tab's sections (sections.ts): which one a page is, and where a step from
// it lands. And when a finger's sweep counts as a step at all (swipe.ts).

import { describe, expect, it } from 'vitest'
import { sectionAt, sectionStep, type Section } from './sections'
import { EDGE_BAND, SWIPE_DISTANCE, swipeStep, type Sweep } from './swipe'

const SECTIONS: Section[] = [
  { to: '/spending?period=-1', label: 'Overview', icon: 'overview', path: '/spending' },
  {
    to: '/spending/activity',
    label: 'Activity',
    icon: 'activity',
    path: '/spending/activity',
    deeper: true,
  },
  { to: '/spending/bills', label: 'Bills', icon: 'receipt', path: '/spending/bills' },
]

describe('sectionAt', () => {
  it('finds the section a page is, by its path alone', () => {
    expect(sectionAt(SECTIONS, '/spending')).toBe(0)
    expect(sectionAt(SECTIONS, '/spending/bills')).toBe(2)
  })

  it('counts pages beneath a section only when it says so', () => {
    expect(sectionAt(SECTIONS, '/spending/activity/import')).toBe(1)
    // The overview leaves it off, so a category's page lights nothing.
    expect(sectionAt(SECTIONS, '/spending/cat-1')).toBe(-1)
    expect(sectionAt(SECTIONS, '/spending/bills/extra')).toBe(-1)
  })
})

describe('sectionStep', () => {
  it('steps to the next section and the one before', () => {
    expect(sectionStep(SECTIONS, '/spending', 1)?.label).toBe('Activity')
    expect(sectionStep(SECTIONS, '/spending/bills', -1)?.label).toBe('Activity')
  })

  it('stops at either end, and off the sections', () => {
    expect(sectionStep(SECTIONS, '/spending', -1)).toBeNull()
    expect(sectionStep(SECTIONS, '/spending/bills', 1)).toBeNull()
    expect(sectionStep(SECTIONS, '/spending/cat-1', 1)).toBeNull()
  })
})

/** A sweep from the middle of a 390px phone, `across` to the side and `down` the screen. */
const sweep = (across: number, down = 0, more: Partial<Sweep> = {}): Sweep => ({
  startX: 200,
  startY: 400,
  endX: 200 + across,
  endY: 400 + down,
  width: 390,
  onOwnGesture: false,
  ...more,
})

describe('swipeStep', () => {
  it('takes a sweep left as the next section and right as the one before', () => {
    expect(swipeStep(sweep(-SWIPE_DISTANCE))).toBe(1)
    expect(swipeStep(sweep(SWIPE_DISTANCE))).toBe(-1)
  })

  it('ignores a sweep too short to be on purpose', () => {
    expect(swipeStep(sweep(-(SWIPE_DISTANCE - 1)))).toBe(0)
  })

  it('ignores a scroll that only drifts sideways', () => {
    expect(swipeStep(sweep(-80, 41))).toBe(0)
    expect(swipeStep(sweep(-80, 40))).toBe(1)
  })

  it("leaves both edges of the screen to the phone's own gestures", () => {
    expect(swipeStep(sweep(120, 0, { startX: EDGE_BAND - 1 }))).toBe(0)
    expect(swipeStep(sweep(-120, 0, { startX: 390 - EDGE_BAND + 1 }))).toBe(0)
    expect(swipeStep(sweep(120, 0, { startX: EDGE_BAND }))).toBe(-1)
  })

  it('leaves a sweep on something with a gesture of its own to that thing', () => {
    expect(swipeStep(sweep(-120, 0, { onOwnGesture: true }))).toBe(0)
  })
})
