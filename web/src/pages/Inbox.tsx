// The Inbox, from the header's bell: what needs the owner now at the top
// (NeedsYouNow), then every alert as it happened, newest first (InboxList),
// then what Leeway watches for. Unread means not yet opened or marked read,
// cleared or not: the bell counts the same, and Mark all read shows while any is.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { useBellCount } from '../components/Bell'
import { Shell } from '../components/Shell'
import { Card } from '../components/design/Card'
import { LoadingOrError } from '../components/ui'
import { InboxList, MarkAllRead } from './inbox/InboxList'
import { NeedsYouNow } from './inbox/NeedsYouNow'
import { WhatLeewayWatches } from './inbox/WhatLeewayWatches'
import { settingsPath } from './settings/paths'

export function Inbox() {
  const inbox = useAction('list_notifications')
  useBellCount(inbox.data?.unread)
  return (
    <Shell>
      <h1>Inbox</h1>
      <h2>Needs you now</h2>
      <NeedsYouNow />
      <div className="inbox-head">
        <h2>Earlier</h2>
        <MarkAllRead unread={inbox.data?.unread ?? 0} />
      </div>
      <Card static="list" label="Notifications" className="tight">
        {inbox.data ? (
          <InboxList items={inbox.data.items} />
        ) : (
          <div className="empty">
            <LoadingOrError error={inbox.error} label="Loading the inbox" />
          </div>
        )}
      </Card>
      <WhatReachesYou />
      <WhatLeewayWatches />
    </Shell>
  )
}

/** Where the owner chooses what comes to the Inbox. */
export const WhatReachesYou = () => (
  <p className="small muted">
    Choose what comes here, and what reaches your phone, in{' '}
    <Link to={settingsPath('notifications')}>Settings, then Notifications</Link>.
  </p>
)
