// How every alert writes its amounts and dates: the owner's currency and
// locale, the same in the app, the check-in and a notification. Pure.

import { formatCents } from '../lib/money.js'
import { shortDate } from '../lib/words.js'
import type { AlertFormat } from './accountAlerts.js'
import type { Settings } from './settings.js'

export const alertFormat = ({
  currency,
  locale,
}: Pick<Settings, 'currency' | 'locale'>): AlertFormat => ({
  money: (cents) => formatCents(cents, currency, locale),
  date: (date) => shortDate(date, locale),
})
