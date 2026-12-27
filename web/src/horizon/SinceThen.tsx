// Beside a goal's date: how far the plan has moved it in the past weeks.
// Nothing while it has not moved, or until a forecast is a week old.

import { plural } from '../../../server/src/lib/words'
import { useAction } from '../api/hooks'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import { lookBack, movedBy, pathOf } from './lookBack'
import type { Horizon } from './outcome'

export function SinceThen({ horizon, id }: { horizon: Horizon; id: string }) {
  const { locale } = useApp().settings
  const weeks = useAction('get_forecast_history').data
  const was = weeks && lookBack(weeks, horizon.today)
  if (!was) return null
  const later = movedBy(was, pathOf(weeks, horizon).at(-1)!, 'plan', id)
  if (!later) return null
  return (
    <small className={later < 0 ? 'hz-tone-save' : 'hz-tone-owe'}>
      {plural(Math.abs(later), 'month')} {later < 0 ? 'sooner' : 'later'} than on{' '}
      {shortDate(was.day, locale)}
    </small>
  )
}
