// How amounts and days are written for this owner, for words that take both.

import { useApp } from './app'
import type { Say } from './bestMoves'
import { shortDate } from './format'

export function useSay(): Say {
  const { money, settings } = useApp()
  return { money, date: (iso) => shortDate(iso, settings.locale) }
}
