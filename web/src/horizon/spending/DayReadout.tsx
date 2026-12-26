// How spending stood on the day looked at: that day, by then, and what was
// left of the plan.

import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { dayLabel, shortDate } from '../../lib/format'
import { LIMIT_WORDS } from '../../lib/spendingLimit'
import { Figure, Standing } from '../Standing'
import { isToday, standingOn, type Spot, type SpendingLately } from './view'

export function DayReadout({ lately, spot }: { lately: SpendingLately; spot: Spot }) {
  const { settings } = useApp()
  const { date, dayCents, soFarCents, leftCents, most } = standingOn(lately, spot)
  const label = dayLabel(date, settings.locale)
  const today = isToday(lately, spot)
  const since = shortDate(lately.stretches[spot.stretch]!.start, settings.locale)
  const onlyThing = most !== null && most.cents === dayCents
  return (
    <Standing
      title={today ? `Today, ${label}` : label}
      note={
        most ? (
          <>
            {onlyThing ? 'All of it went to' : 'The most went to'} {most.name}
            {!onlyThing && (
              <>
                , <Money cents={most.cents} />
              </>
            )}
            .
          </>
        ) : (
          emptyNote(today)
        )
      }
    >
      <Figure name={today ? 'Today' : 'That day'} cents={dayCents} />
      <Figure name={`Since ${since}`} cents={soFarCents} />
      {leftCents !== null &&
        (leftCents < 0 ? (
          <Figure name={LIMIT_WORDS[lately.by!].past} cents={-leftCents} tone="hz-tone-owe" />
        ) : (
          <Figure name="Left to spend" cents={leftCents} tone="hz-tone-save" />
        ))}
    </Standing>
  )
}

const emptyNote = (today: boolean) =>
  today
    ? 'Nothing has come in from today yet. Move along the picture to see any day.'
    : 'Nothing was spent that day.'
