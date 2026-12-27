// The look the app wears now (look.ts), for what is drawn on any page.

import { useHref } from 'react-router-dom'
import { TRIAL } from '../routes'
import { useApp } from './app'
import { lookOf, type Look } from './look'

/** Whether the app is open at the trial's addresses. The router knows: its own "/" is the trial's start. */
export const useTrying = (): boolean => useHref('/') === TRIAL

export const useLook = (): Look => lookOf(useApp().settings.appearance.theme, useTrying())
