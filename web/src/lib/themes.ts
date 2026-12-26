// The themes: a light and a dark set of colors each, with the font and corners
// they come with. lib/theme.ts puts one on the page, with the owner's own
// choices over it.

import type { Settings } from '../api/client'
import type { Mode } from './depth'

export type Appearance = Settings['appearance']
export type ThemeId = Appearance['theme']
export type FontId = Exclude<Appearance['font'], 'theme'>

type Tokens = Record<
  | 'bg'
  | 'surface'
  | 'surface-2'
  | 'ink'
  | 'muted'
  | 'line'
  | 'accent'
  | 'accent-ink'
  | 'good'
  | 'warn'
  | 'warn-fill'
  | 'warn-soft'
  | 'over'
  | 'over-fill'
  | 'over-soft'
  | 'track'
  | 'shadow',
  string
>

const LIGHT_SHADOW = '0 1px 2px rgba(20,23,26,.04),0 10px 30px rgba(20,23,26,.05)'

export const THEMES: Record<
  ThemeId,
  { name: string; description: string; mode: Mode; font: FontId; radius: number } & Record<
    Mode,
    Tokens
  >
> = {
  harbor: {
    name: 'Harbor',
    description: 'Light and calm',
    mode: 'light',
    font: 'geist',
    radius: 16,
    light: {
      bg: '#F3F4EF',
      surface: '#FFFFFF',
      'surface-2': '#ECEEE7',
      ink: '#15171A',
      muted: '#596068',
      line: '#DFE2DA',
      accent: '#1F4FE0',
      'accent-ink': '#FFFFFF',
      good: '#1B7A47',
      warn: '#935400',
      'warn-fill': '#E89B1A',
      'warn-soft': '#FCEFD9',
      over: '#A3281F',
      'over-fill': '#E0483B',
      'over-soft': '#FBE4E1',
      track: '#E9EBE4',
      shadow: LIGHT_SHADOW,
    },
    dark: {
      bg: '#0E1318',
      surface: '#151C23',
      'surface-2': '#1B242D',
      ink: '#E8EDF2',
      muted: '#93A0AD',
      line: '#24303B',
      accent: '#7FA2FF',
      'accent-ink': '#0E1318',
      good: '#5CCF8C',
      warn: '#F2B24A',
      'warn-fill': '#F2B24A',
      'warn-soft': '#2D2413',
      over: '#F7705E',
      'over-fill': '#FF6B57',
      'over-soft': '#341B18',
      track: '#222C36',
      shadow: 'none',
    },
  },
  night: {
    name: 'Night',
    description: 'Dark and quiet',
    mode: 'dark',
    font: 'geist',
    radius: 16,
    light: {
      bg: '#F6F7F9',
      surface: '#FFFFFF',
      'surface-2': '#EEF0F3',
      ink: '#14171B',
      muted: '#5B636D',
      line: '#E0E3E8',
      accent: '#2F54D9',
      'accent-ink': '#FFFFFF',
      good: '#1B7A47',
      warn: '#935400',
      'warn-fill': '#E89B1A',
      'warn-soft': '#FCEFD9',
      over: '#A3281F',
      'over-fill': '#E0483B',
      'over-soft': '#FBE4E1',
      track: '#E8EAEE',
      shadow: LIGHT_SHADOW,
    },
    dark: {
      bg: '#0D0F12',
      surface: '#15181D',
      'surface-2': '#1C2026',
      ink: '#EDEFF2',
      muted: '#9AA1AA',
      line: '#262B32',
      accent: '#86A8FF',
      'accent-ink': '#0D0F12',
      good: '#5CCF8C',
      warn: '#F2B24A',
      'warn-fill': '#F2B24A',
      'warn-soft': '#2D2413',
      over: '#F7705E',
      'over-fill': '#FF6B57',
      'over-soft': '#341B18',
      track: '#232830',
      shadow: 'none',
    },
  },
  neon: {
    name: 'Neon',
    description: 'Dark, high contrast',
    mode: 'dark',
    font: 'space-grotesk',
    radius: 6,
    light: {
      bg: '#F6F6FB',
      surface: '#FFFFFF',
      'surface-2': '#EEEEF7',
      ink: '#0B0B1A',
      muted: '#5A5F80',
      line: '#DCDDEE',
      accent: '#007864',
      'accent-ink': '#FFFFFF',
      good: '#007864',
      warn: '#806200',
      'warn-fill': '#E6B800',
      'warn-soft': '#FFF5CC',
      over: '#A8134E',
      'over-fill': '#FF4D7A',
      'over-soft': '#FDE3EC',
      track: '#E6E6F2',
      shadow: '0 0 0 1px #DCDDEE',
    },
    dark: {
      bg: '#08080F',
      surface: '#10101C',
      'surface-2': '#171729',
      ink: '#E8F0FF',
      muted: '#8F96BA',
      line: '#25274B',
      accent: '#00E5C0',
      'accent-ink': '#06060C',
      good: '#00E5C0',
      warn: '#FFD23F',
      'warn-fill': '#FFD23F',
      'warn-soft': '#2A2410',
      over: '#FF5C85',
      'over-fill': '#FF4D7A',
      'over-soft': '#2E1020',
      track: '#1D1E36',
      shadow: '0 0 0 1px #25274B',
    },
  },
  // One open ground with hairlines for edges, and color kept for what money is doing.
  horizon: {
    name: 'Horizon',
    description: 'The new Leeway: pictures first',
    mode: 'dark',
    font: 'saira',
    radius: 12,
    light: {
      bg: '#F3F8F6',
      surface: '#FFFFFF',
      'surface-2': '#E8F1ED',
      ink: '#07140F',
      muted: '#48605A',
      line: '#C5D6D0',
      accent: '#0B6B4C',
      'accent-ink': '#FFFFFF',
      good: '#177A50',
      warn: '#7A5600',
      'warn-fill': '#F0B91F',
      'warn-soft': '#FBF0CF',
      over: '#A3281F',
      'over-fill': '#DE4A30',
      'over-soft': '#FBE4DE',
      track: '#DDE9E4',
      shadow: 'none',
    },
    dark: {
      bg: '#07110F',
      surface: '#0E1D1A',
      'surface-2': '#152925',
      ink: '#F2F8F6',
      muted: '#A3BAB4',
      line: '#29413B',
      accent: '#9DF5D3',
      'accent-ink': '#06120F',
      good: '#7DE8BC',
      warn: '#FFD35C',
      'warn-fill': '#FFD35C',
      'warn-soft': '#2C2611',
      over: '#FF7D66',
      'over-fill': '#FF6B52',
      'over-soft': '#371B14',
      track: '#1D332E',
      shadow: 'none',
    },
  },
}
