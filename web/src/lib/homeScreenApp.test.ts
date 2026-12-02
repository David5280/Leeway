// Telling the app on an iPhone's Home Screen apart from Safari and other devices.

import { afterEach, describe, expect, it, vi } from 'vitest'
import { isAppleHomeScreenApp } from './homeScreenApp'

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15'
const ANDROID = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 Chrome/140.0'

/** A browser with this user agent, opened from the Home Screen or not. */
function browser(userAgent: string, standalone: boolean) {
  vi.stubGlobal('navigator', { userAgent, maxTouchPoints: 5, standalone })
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
}

afterEach(() => vi.unstubAllGlobals())

describe('isAppleHomeScreenApp', () => {
  it('is true only for an iPhone opened from the Home Screen', () => {
    browser(IPHONE, true)
    expect(isAppleHomeScreenApp()).toBe(true)
    browser(IPHONE, false)
    expect(isAppleHomeScreenApp()).toBe(false)
  })

  it('is false for an installed app elsewhere, where a new tab can still hand back', () => {
    browser(ANDROID, true)
    expect(isAppleHomeScreenApp()).toBe(false)
  })
})
