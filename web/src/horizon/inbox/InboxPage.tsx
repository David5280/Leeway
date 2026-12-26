// The Inbox in the new look: how many things need the owner now, each opening
// where it is dealt with, then which alerts keep coming back and when. Below
// is every alert as it happened, all of them or one kind, and what is watched.

import { useState } from 'react'
import { plural } from '../../../../server/src/lib/words'
import { useAction } from '../../api/hooks'
import { useBellCount } from '../../components/Bell'
import { Card } from '../../components/design/Card'
import { Shell } from '../../components/Shell'
import { InboxList, MarkAllRead, type InboxItem } from '../../pages/inbox/InboxList'
import { NeedsNowRows } from '../../pages/inbox/NeedsYouNow'
import { useNeedsNow } from '../../pages/inbox/useNeedsNow'
import { WhatLeewayWatches } from '../../pages/inbox/WhatLeewayWatches'
import { WhatReachesYou } from '../../pages/Inbox'
import { KIND_TEXT } from '../../pages/settings/notifications/notificationText'
import { Cards } from '../Cards'
import '../horizon.css'
import { Problem } from '../Page'
import type { AlertKind } from './comingBack'
import './inbox.css'
import { KindLines } from './KindLines'

export function InboxPage() {
  const { data: inbox, error: unreadable } = useAction('list_notifications')
  const { now, error } = useNeedsNow()
  const [picked, setPicked] = useState<AlertKind | null>(null)
  useBellCount(inbox?.unread)
  // A kind whose last alert was just dismissed is no longer there to list.
  const kind = inbox?.items.some((item) => item.kind === picked) ? picked : null
  return (
    <Shell>
      <div className="hz">
        {now && (
          <div className="hz-view">
            <InboxHeadline count={now.count} unread={inbox?.unread} />
            {now.count > 0 && (
              <section className="hz-alerts" aria-label="Needs you now">
                <NeedsNowRows now={now} />
              </section>
            )}
          </div>
        )}
        {error && <Problem>Leeway couldn’t check what needs you just now. {error.message}</Problem>}
        {/* One alert alone is no pattern. */}
        {inbox && inbox.items.length > 1 && (
          <KindLines items={inbox.items} picked={kind} onPick={setPicked} />
        )}
        {unreadable && !inbox && (
          <Problem>Leeway couldn’t read your alerts just now. {unreadable.message}</Problem>
        )}
      </div>
      {inbox && <EveryAlert items={inbox.items} unread={inbox.unread} kind={kind} />}
    </Shell>
  )
}

function InboxHeadline({ count, unread }: { count: number; unread: number | undefined }) {
  return (
    <header className="hz-headline">
      <h1>
        {count === 0
          ? 'Nothing needs you now'
          : `${plural(count, 'thing')} ${count === 1 ? 'needs' : 'need'} you now`}
      </h1>
      <p className="hz-why">
        {count > 0 && 'The most pressing comes first. '}
        {unread ? `${plural(unread, 'alert')} below ${unread === 1 ? 'is' : 'are'} new.` : null}
        {unread === 0 && 'You have seen every alert below.'}
      </p>
    </header>
  )
}

/** Every alert kept, or the ones of the kind picked, then what is watched for. */
const EveryAlert = ({
  items,
  unread,
  kind,
}: {
  items: InboxItem[]
  unread: number
  kind: AlertKind | null
}) => (
  <Cards
    title={kind ? KIND_TEXT[kind].label : 'Every alert'}
    controls={<MarkAllRead unread={unread} />}
  >
    <Card static="list" label="Notifications" className="tight">
      <InboxList items={kind ? items.filter((item) => item.kind === kind) : items} />
    </Card>
    <WhatLeewayWatches />
    <WhatReachesYou />
  </Cards>
)
