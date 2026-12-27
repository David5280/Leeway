// Whether money still moves to accounts Leeway cannot see. A usual month holds
// it back from the cards and goals, so the page says when it last went out and
// what would be left without it, and one press says it has stopped. Leeway also
// tells by itself once it has been quiet for long enough (sentAway.ts).

import { useUpdateSettings } from '../../api/settings'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import type { UsualMonthData } from './monthSteps'

export function MovedAway({ month }: { month: UsualMonthData }) {
  const { settings } = useApp()
  const save = useUpdateSettings()
  if (!month.sentAwayLast) return null
  const { on, stopped } = month.sentAwayLast
  const day = shortDate(on, settings.locale)
  if (stopped === null) {
    return (
      <div className="hz-asks hz-moved" role="group" aria-label="Money moved to other accounts">
        <p>
          Money last moved to an account outside Leeway on {day}. If you’ve stopped, a usual month
          leaves <Money cents={month.monthlyCents + month.sentAwayCents} />. If not, connect that
          account.
        </p>
        <button
          type="button"
          className="hz-chip"
          disabled={save.isPending}
          onClick={() => save.mutate({ transfersStoppedOn: on })}
        >
          I’ve stopped
        </button>
        <ErrorNote error={save.error} />
      </div>
    )
  }
  return (
    <div className="hz-moved">
      <p className="hz-hint">
        Nothing has moved to an account outside Leeway since {day}, so none is counted. If it paid
        for something, that counts once you pay it from an account that’s here.
      </p>
      {stopped === 'said' && (
        <button
          type="button"
          className="hz-link"
          disabled={save.isPending}
          onClick={() => save.mutate({ transfersStoppedOn: null })}
        >
          Count it again
        </button>
      )}
      <ErrorNote error={save.error} />
    </div>
  )
}
