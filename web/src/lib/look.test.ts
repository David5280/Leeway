import { describe, expect, it } from 'vitest'
import { settings } from '../test/fake'
import { appearanceIn, HORIZON, lookOf, routerBase } from './look'

const chosen = { ...settings.appearance, theme: 'harbor', accent: 'pink', mode: 'light' } as const

describe('where the router starts', () => {
  it('is at the trial for any address in it, and at the app’s own start for the rest', () => {
    expect(routerBase('/horizon')).toBe('/horizon')
    expect(routerBase('/horizon/plan/cards')).toBe('/horizon')
    expect(routerBase('/horizons')).toBe('/')
    expect(routerBase('/plan')).toBe('/')
  })
})

describe('the look the app wears', () => {
  it('is the new one while it is tried, and for good once Horizon is picked', () => {
    expect(lookOf('harbor', true)).toBe('horizon')
    expect(lookOf('harbor', false)).toBe('current')
    expect(lookOf('horizon', false)).toBe('horizon')
  })
})

describe('the appearance the app is drawn in', () => {
  it('is the owner’s own outside the trial', () => {
    expect(appearanceIn(chosen, false)).toBe(chosen)
  })

  it('is Horizon as designed while it is tried, in the owner’s light or dark', () => {
    expect(appearanceIn(chosen, true)).toEqual({ ...chosen, ...HORIZON })
  })

  it('keeps the owner’s accent once Horizon is their theme', () => {
    const own = { ...chosen, theme: 'horizon' } as const
    expect(appearanceIn(own, true)).toBe(own)
  })
})
