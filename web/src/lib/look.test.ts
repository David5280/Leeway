import { describe, expect, it } from 'vitest'
import { paths } from '../routes'
import { settings } from '../test/fake'
import { appearanceAt, HORIZON, isRebuilt, lookAt } from './look'

const chosen = { ...settings.appearance, theme: 'harbor', accent: 'pink', mode: 'light' } as const

describe('the look a page wears', () => {
  it('knows the rebuilt pages by their address', () => {
    expect(isRebuilt(paths.horizon())).toBe(true)
    expect(isRebuilt(paths.horizonPlan())).toBe(true)
    expect(isRebuilt('/horizons')).toBe(false)
    expect(isRebuilt(paths.plan())).toBe(false)
  })

  it('is the new one on a rebuilt page under any theme, and everywhere once Horizon is picked', () => {
    expect(lookAt('harbor', paths.horizon())).toBe('horizon')
    expect(lookAt('harbor', paths.home())).toBe('current')
    expect(lookAt('horizon', paths.settings())).toBe('horizon')
  })
})

describe('the appearance a page is drawn in', () => {
  it('is the owner’s own on every page of theirs', () => {
    expect(appearanceAt(chosen, paths.plan())).toBe(chosen)
  })

  it('is Horizon as designed on a page being tried, in the owner’s light or dark', () => {
    expect(appearanceAt(chosen, paths.horizonPlan())).toEqual({ ...chosen, ...HORIZON })
  })

  it('keeps the owner’s accent on a rebuilt page once Horizon is their theme', () => {
    const own = { ...chosen, theme: 'horizon' } as const
    expect(appearanceAt(own, paths.horizonPlan())).toBe(own)
  })
})
