// "Are your cards going down?": what really happened to them over the last few
// paychecks, beside the plan above, which counts on new charges being paid
// off. Each paycheck climbs by what went on the cards and falls by what was
// paid, from what was owed then to what is owed now, with what it takes to
// bring them down from here. Not there without a card a bank feeds.

import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { monthYear, shortDate } from '../../lib/format'
import {
  ANSWERS,
  dateWords,
  nextTitle,
  roomWords,
  wayOf,
  type CardDirection,
} from '../../pages/plan/cards/directionText'
import { Legend } from '../Legend'
import { CardFlows } from './CardFlows'
import { flowSteps } from './flows'

const LEGEND = [
  ['owe', 'Put on your cards'],
  ['save', 'Paid'],
] as const

const TONES = { up: 'hz-tone-owe', down: 'hz-tone-save', level: undefined } as const

export function CardsLately({ debtFreeDate }: { debtFreeDate: string | null }) {
  const direction = useAction('get_card_direction').data
  if (!direction) return null
  return (
    <section className="hz-wide hz-lately" aria-labelledby="lately">
      <div>
        <h2 id="lately">Are your cards going down?</h2>
        <Answer direction={direction} />
        <Next direction={direction} debtFreeDate={debtFreeDate} />
      </div>
      <div>
        <Legend entries={LEGEND} />
        <CardFlows steps={flowSteps(direction)} />
        <p className="hz-hint">
          By paycheck. Interest and fees count as put on, refunds take charges back, and pending
          charges join once they post.
        </p>
      </div>
    </section>
  )
}

function Answer({ direction }: { direction: CardDirection }) {
  const { locale } = useApp().settings
  const { changeCents, owedCents, startedCents, periods } = direction
  const way = wayOf(changeCents)
  return (
    <>
      <p className="hz-lately-said">
        <strong className={TONES[way]}>
          {ANSWERS[way]}
          {way !== 'level' && (
            <>
              {' '}
              <Money cents={Math.abs(changeCents)} />
            </>
          )}
        </strong>
      </p>
      <p>
        You owed <Money cents={startedCents} /> on {shortDate(periods[0]!.start, locale)} and owe{' '}
        <Money cents={owedCents} /> now.
        {way === 'up' && <Holidays since={periods[0]!.start} />}
      </p>
    </>
  )
}

/** What the holidays had to do with it, when they fell in the same days. */
function Holidays({ since }: { since: string }) {
  const holidays = useAction('get_unusual_spending').data?.holidays
  if (!holidays || holidays.through < since) return null
  return (
    <>
      {' '}
      The holidays cost about <Money cents={holidays.extraCents} /> over your usual in that time, so
      part of this may pass.
    </>
  )
}

/** What brings them down from here, and what the date above leaves out while they climb. */
function Next({
  direction: { changeCents, room },
  debtFreeDate,
}: {
  direction: CardDirection
  debtFreeDate: string | null
}) {
  const { settings, money } = useApp()
  const { locale } = settings
  if (!room) return null
  const dateNote = dateWords(changeCents, debtFreeDate && monthYear(debtFreeDate, locale))
  return (
    <>
      <p className="hz-lately-next">
        <strong>{nextTitle(changeCents)}</strong> {roomWords(room, locale, money)}
      </p>
      {dateNote && <p className="hz-hint">{dateNote}</p>}
    </>
  )
}
