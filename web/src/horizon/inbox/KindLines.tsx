// Which alerts keep coming back, and when: a line for each kind with a mark
// for every time it came. Pressing one lists only those below; pressing it
// again lists them all.

import { useState } from 'react'
import { Link } from 'react-router-dom'
import { plural } from '../../../../server/src/lib/words'
import { useApp } from '../../lib/app'
import { isoDaysAgo } from '../../lib/dates'
import { shortDate } from '../../lib/format'
import { KIND_TEXT } from '../../pages/settings/notifications/notificationText'
import type { InboxItem } from '../../pages/inbox/InboxList'
import { paths } from '../../routes'
import {
  BEFORE_PAYDAY_DAYS,
  comingBack,
  lowBeforePayday,
  type AlertKind,
  type KindLine,
} from './comingBack'

/** Kinds that cost money the day they come, marked in the color of what is owed. */
const COSTLY: ReadonlySet<AlertKind> = new Set([
  'overdrawn',
  'over_limit',
  'payment_overdue',
  'overdraft_fee',
])

export function KindLines({
  items,
  picked,
  onPick,
}: {
  items: InboxItem[]
  /** The kind listed below; null for all of them. */
  picked: AlertKind | null
  onPick: (kind: AlertKind | null) => void
}) {
  const { settings } = useApp()
  // Today stays where it was while the page is open, so no mark moves as one is pressed.
  const [now] = useState(Date.now)
  const back = comingBack(items, now)
  return (
    <section className="hz-coming-back" aria-labelledby="back">
      <h2 id="back">What keeps coming back</h2>
      <p className="hz-hint">
        Each mark is a time it came. Press a line to list only those.
        {back.lines.some(({ kind }) => COSTLY.has(kind)) && ' The orange ones can cost you fees.'}
      </p>
      {lowBeforePayday(back) && <LowBeforePayday />}
      <ul className="hz-kinds">
        {back.lines.map((line) => (
          <li key={line.kind}>
            <KindRow
              line={line}
              pressed={line.kind === picked}
              onPress={() => onPick(line.kind === picked ? null : line.kind)}
            />
          </li>
        ))}
      </ul>
      <p className="hz-kinds-ends" aria-hidden="true">
        <span>{shortDate(isoDaysAgo(back.days, settings.timeZone), settings.locale)}</span>
        <span>Today</span>
      </p>
    </section>
  )
}

/** What the marks have in common, and the one change that would ease it. */
const LowBeforePayday = () => (
  <p className="hz-say">
    You mostly run low in the {BEFORE_PAYDAY_DAYS} days before payday. Moving a bill to just after
    payday would ease that.{' '}
    <Link to={paths.bills()} className="hz-link">
      See your bills
    </Link>
  </p>
)

function KindRow({
  line: { kind, times },
  pressed,
  onPress,
}: {
  line: KindLine
  pressed: boolean
  onPress: () => void
}) {
  return (
    <button type="button" className="hz-kind" aria-pressed={pressed} onClick={onPress}>
      <strong>{KIND_TEXT[kind].label}</strong>
      <span className="hz-kind-count">{plural(times.length, 'time')}</span>
      <span className={COSTLY.has(kind) ? 'hz-kind-line hz-costly' : 'hz-kind-line'}>
        {times.map((at, index) => (
          <span key={index} style={{ left: `${at * 100}%` }} />
        ))}
      </span>
    </button>
  )
}
