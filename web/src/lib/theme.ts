// Puts a theme (lib/themes.ts) on the page as CSS variables, with the owner's
// accent, font, corners and density layered on top.

import { DEPTH, type Mode } from './depth'
import { placeVariables } from './places'
import { THEMES, type Appearance, type FontId } from './themes'

export const ACCENTS = {
  blue: { name: 'Blue', light: '#1F4FE0', dark: '#86A8FF' },
  teal: { name: 'Teal', light: '#0F766E', dark: '#2DD4BF' },
  violet: { name: 'Violet', light: '#5B3FD1', dark: '#A996FF' },
  orange: { name: 'Orange', light: '#B54708', dark: '#FF9F5A' },
  pink: { name: 'Pink', light: '#B4236B', dark: '#FF7AB8' },
  mint: { name: 'Mint', light: '#047857', dark: '#00E5C0' },
} as const

/**
 * Lends money its commas and points from a proportional font, ahead of each
 * monospaced font, which would give them a whole digit's width and turn
 * "$2,485" into "$2 , 485". The face covers only those marks (see styles.css),
 * so the digits still come from the theme's monospaced font. Only money uses
 * it: code and addresses keep every character the same width.
 */
export const NUMBER_MARKS = "'Leeway Number Marks'"

const SAIRA = "'Saira Semi Condensed', 'Arial Narrow', system-ui, sans-serif"

/**
 * Each font choice: one for words, and a monospaced one for code, which sets
 * numbers too unless the font has even digits of its own (`numbers`).
 */
export const FONTS: Record<FontId, { name: string; ui: string; mono: string; numbers?: string }> = {
  geist: {
    name: 'Geist',
    ui: "'Geist', system-ui, sans-serif",
    mono: "'Geist Mono', ui-monospace, monospace",
  },
  'space-grotesk': {
    name: 'Space Grotesk',
    ui: "'Space Grotesk', system-ui, sans-serif",
    mono: "'JetBrains Mono', ui-monospace, monospace",
  },
  'ibm-plex': {
    name: 'IBM Plex',
    ui: "'IBM Plex Sans', system-ui, sans-serif",
    mono: "'IBM Plex Mono', ui-monospace, monospace",
  },
  saira: {
    name: 'Saira',
    ui: SAIRA,
    mono: "'Geist Mono', ui-monospace, monospace",
    numbers: SAIRA,
  },
  system: {
    name: 'System',
    ui: 'system-ui, -apple-system, "Segoe UI", sans-serif',
    mono: 'ui-monospace, "SF Mono", Menlo, monospace',
  },
}

export const CORNERS = { round: 16, soft: 8, square: 2 } as const

/** Which of a theme's two color sets to use. */
function resolveMode(appearance: Appearance, prefersDark: boolean): Mode {
  if (appearance.mode === 'light' || appearance.mode === 'dark') return appearance.mode
  if (appearance.mode === 'system') return prefersDark ? 'dark' : 'light'
  return THEMES[appearance.theme].mode
}

/** Black or white text, whichever reads better on a color. */
export function inkOn(hex: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b
  return luminance > 0.4 ? '#0B0B12' : '#FFFFFF'
}

/** Every CSS variable for an appearance, ready to set on the page. */
export function themeVariables(
  appearance: Appearance,
  prefersDark: boolean,
): { mode: Mode; vars: Record<string, string> } {
  const theme = THEMES[appearance.theme]
  const mode = resolveMode(appearance, prefersDark)
  const tokens = { ...theme[mode] }
  if (appearance.accent !== 'theme') {
    const accent =
      appearance.accent in ACCENTS
        ? ACCENTS[appearance.accent as keyof typeof ACCENTS][mode]
        : appearance.accent
    tokens.accent = accent
    tokens['accent-ink'] = inkOn(accent)
  }
  const font = FONTS[appearance.font === 'theme' ? theme.font : appearance.font]
  const radius = appearance.corners === 'theme' ? theme.radius : CORNERS[appearance.corners]
  const compact = appearance.density === 'compact'
  const vars: Record<string, string> = {
    '--font-ui': font.ui,
    '--font-mono': font.mono,
    '--font-num': font.numbers ?? `${NUMBER_MARKS}, ${font.mono}`,
    '--radius': `${radius}px`,
    '--radius-sm': `${Math.min(radius, 10)}px`,
    '--pad': compact ? '16px' : '24px',
    '--gap': compact ? '12px' : '20px',
  }
  // Colors first, then each tab's place color (lib/places.ts) and the depth
  // that layers the surfaces (lib/depth.ts).
  for (const [key, value] of Object.entries(tokens)) vars[`--${key}`] = value
  Object.assign(vars, placeVariables(appearance.theme, mode, tokens.ink))
  for (const [key, value] of Object.entries(DEPTH[appearance.theme][mode])) vars[`--${key}`] = value
  return { mode, vars }
}

/** Applies an appearance to the whole page. */
export function applyAppearance(appearance: Appearance, prefersDark: boolean): void {
  const { mode, vars } = themeVariables(appearance, prefersDark)
  const root = document.documentElement
  for (const [key, value] of Object.entries(vars)) root.style.setProperty(key, value)
  root.dataset.mode = mode
  root.style.colorScheme = mode
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', vars['--bg']!)
}

/** Category colors that read well on both light and dark backgrounds. */
export const CATEGORY_COLORS = [
  ['Blue', '#3987E5'],
  ['Orange', '#E0622D'],
  ['Aqua', '#1BA876'],
  ['Pink', '#DE6593'],
  ['Violet', '#7F70E0'],
  ['Green', '#2E9E3A'],
  ['Gold', '#D99A16'],
  ['Slate', '#8390A2'],
] as const
