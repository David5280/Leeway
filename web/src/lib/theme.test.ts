import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryRouter, useNavigate } from 'react-router-dom'
import { paths } from '../routes'
import { settings } from '../test/fake'
import { useAppearance } from './app'
import { PLACE_IDS, PLACES, placeVariable } from './places'
import { applyAppearance, FONTS, inkOn, NUMBER_MARKS, themeVariables } from './theme'
import { THEMES, type ThemeId } from './themes'

afterEach(() => vi.unstubAllGlobals())

const base = settings.appearance

describe('theme', () => {
  it('uses the theme defaults: Night is dark', () => {
    const { mode, vars } = themeVariables(base, false)
    expect(mode).toBe('dark')
    expect(vars['--bg']).toBe(THEMES.night.dark.bg)
    expect(vars['--radius']).toBe(`${THEMES.night.radius}px`)
  })

  it('follows the device when asked', () => {
    expect(themeVariables({ ...base, mode: 'system' }, false).mode).toBe('light')
    expect(themeVariables({ ...base, mode: 'system' }, true).mode).toBe('dark')
  })

  it('layers accent, corners, density and font on top', () => {
    const { vars } = themeVariables(
      { ...base, accent: '#ffcc00', corners: 'square', density: 'compact', font: 'system' },
      true,
    )
    expect(vars['--accent']).toBe('#ffcc00')
    expect(vars['--accent-ink']).toBe('#0B0B12')
    expect(vars['--radius']).toBe('2px')
    expect(vars['--pad']).toBe('16px')
    expect(vars['--font-ui']).toContain('system-ui')
  })

  it('sets money with tight commas and points ahead of monospaced digits', () => {
    // The face is declared in styles.css under this very name.
    expect(NUMBER_MARKS).toBe("'Leeway Number Marks'")
    for (const id of ['geist', 'space-grotesk', 'ibm-plex', 'system'] as const) {
      const { vars } = themeVariables({ ...base, font: id }, true)
      expect(vars['--font-num']).toBe(`${NUMBER_MARKS}, ${FONTS[id].mono}`)
    }
  })

  it('sets money in the words’ own font where that has even digits', () => {
    const { vars } = themeVariables({ ...base, theme: 'horizon' }, true)
    expect(vars['--font-num']).toBe(FONTS.saira.ui)
    expect(vars['--font-num']).toBe(vars['--font-ui'])
  })

  it('keeps code on the plain monospaced font, every character the same width', () => {
    for (const id of Object.keys(FONTS) as (keyof typeof FONTS)[]) {
      const { vars } = themeVariables({ ...base, font: id }, true)
      expect(vars['--font-mono']).toBe(FONTS[id].mono)
      expect(vars['--font-mono']).not.toContain(NUMBER_MARKS)
    }
    expect(themeVariables({ ...base, font: 'ibm-plex' }, true).vars['--font-mono']).toBe(
      "'IBM Plex Mono', ui-monospace, monospace",
    )
  })

  it('sets the five place colors for every theme and mode, Home wearing the ink', () => {
    for (const theme of Object.keys(THEMES) as ThemeId[]) {
      for (const mode of ['light', 'dark'] as const) {
        const { vars } = themeVariables({ ...base, theme, mode }, false)
        for (const place of PLACE_IDS) expect(vars[placeVariable(place)]).toMatch(/^#[0-9A-F]{6}$/i)
        expect(vars['--place-home']).toBe(THEMES[theme][mode].ink)
        expect(vars['--place-spend']).toBe(PLACES[theme][mode].spend)
        expect(vars['--place-wealth']).toBe(PLACES[theme][mode].wealth)
      }
    }
  })

  it('keeps the place colors when the owner picks an accent, which is for buttons and links', () => {
    const { vars } = themeVariables({ ...base, accent: 'orange' }, true)
    expect(vars['--accent']).not.toBe(THEMES.night.dark.accent)
    expect(vars['--place-spend']).toBe(PLACES.night.dark.spend)
  })

  it('picks readable text for a color', () => {
    expect(inkOn('#000000')).toBe('#FFFFFF')
    expect(inkOn('#FFFFFF')).toBe('#0B0B12')
  })

  it('applies to the page', () => {
    applyAppearance({ ...base, theme: 'harbor' }, false)
    expect(document.documentElement.style.getPropertyValue('--bg')).toBe(THEMES.harbor.light.bg)
    expect(document.documentElement.dataset.mode).toBe('light')
  })
})

/** A stand-in for the device's dark mode setting that a test can flip. */
function fakeDevice(dark: boolean) {
  const listeners = new Set<() => void>()
  const media = {
    matches: dark,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }
  vi.stubGlobal('matchMedia', () => media)
  return {
    listeners,
    switchTo(next: boolean) {
      media.matches = next
      act(() => listeners.forEach((listener) => listener()))
    },
  }
}

describe('following the device', () => {
  it('repaints the page when the device switches between light and dark', () => {
    const device = fakeDevice(false)
    renderHook(() => useAppearance({ ...base, mode: 'system' }), { wrapper: MemoryRouter })
    expect(document.documentElement.dataset.mode).toBe('light')
    device.switchTo(true)
    expect(document.documentElement.dataset.mode).toBe('dark')
  })

  it('stops listening to the device once the page is gone', () => {
    const device = fakeDevice(false)
    const { unmount } = renderHook(() => useAppearance(base), { wrapper: MemoryRouter })
    expect(device.listeners.size).toBe(1)
    unmount()
    expect(device.listeners.size).toBe(0)
  })
})

describe('following the address', () => {
  it('draws a rebuilt page in Horizon, and the owner’s theme again after it', () => {
    const ground = () => document.documentElement.style.getPropertyValue('--bg')
    const { result } = renderHook(
      () => {
        useAppearance(base)
        return useNavigate()
      },
      { wrapper: MemoryRouter },
    )
    expect(ground()).toBe(THEMES.night.dark.bg)
    act(() => void result.current(paths.horizonPlan()))
    expect(ground()).toBe(THEMES.horizon.dark.bg)
    act(() => void result.current(paths.plan()))
    expect(ground()).toBe(THEMES.night.dark.bg)
  })
})
