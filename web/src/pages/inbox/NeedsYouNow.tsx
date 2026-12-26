// The top of the Inbox: everything that needs the owner now (useNeedsNow.ts),
// in one card. Heads up on Home shows the first few of these.

import { AlertRows } from '../../components/AccountAlerts'
import { AiSpendAlert } from '../../components/AiSpendAlert'
import { Card } from '../../components/design/Card'
import { LoadingOrError } from '../../components/ui'
import { HeadsUpRows } from '../../widgets/Alerts'
import { useNeedsNow, type NeedsNow } from './useNeedsNow'

export function NeedsYouNow() {
  const { now, error } = useNeedsNow()
  if (!now) {
    return (
      <Card static="empty" label="Needs you now" className="tight">
        <div className="empty">
          <LoadingOrError error={error} label="Loading what needs you" />
        </div>
      </Card>
    )
  }
  return (
    <Card static="list" label="Needs you now" className="tight">
      {now.count === 0 ? (
        <p className="empty">Nothing needs you right now.</p>
      ) : (
        <NeedsNowRows now={now} />
      )}
    </Card>
  )
}

/** Each one as a row that opens where it is dealt with. */
export const NeedsNowRows = ({ now: { alerts, others, aiAlert } }: { now: NeedsNow }) => (
  <>
    <AlertRows alerts={alerts} />
    <HeadsUpRows items={others} />
    {aiAlert && <AiSpendAlert alert={aiAlert} linked />}
  </>
)
