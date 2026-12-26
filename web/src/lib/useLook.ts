// The look the page on screen wears (look.ts), for what is drawn on any of them.

import { useLocation } from 'react-router-dom'
import { useApp } from './app'
import { lookAt, type Look } from './look'

export const useLook = (): Look =>
  lookAt(useApp().settings.appearance.theme, useLocation().pathname)
