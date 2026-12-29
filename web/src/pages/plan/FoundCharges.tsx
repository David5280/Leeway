// Repeating charges found in history and not tracked yet, each one tap from
// being tracked as a bill or a subscription: the owner picks which right on
// the row, with the kind the charges suggest drawn first. The bill takes the
// name, usual amount, due day, cadence and account found (track_recurring),
// and a toast offers Undo. It can be changed afterwards like any other. A
// subscription the owner cancelled is said so instead, and Leeway warns if it
// charges again.
// Above them, the first few by name and what they come to a month, since
// safe to spend holds nothing back for a charge until it is tracked.

import { useCallback, useState } from 'react'
import { chargesIn, monthlyCostOf } from '../../../../server/src/domain/recurringSeries'
import type { Bill, RecurringSeries } from '../../api/client'
import { useAction, useActionMutation } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { Toast } from '../../components/Toast'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { BILL_CADENCES } from './text'

type Kind = RecurringSeries['suggestedKind']

/** The two kinds a charge can be tracked as. */
const KINDS: { kind: Kind; label: string }[] = [
  { kind: 'bill', label: 'Bill' },
  { kind: 'subscription', label: 'Subscription' },
]

/** How many are named; the rest are counted. */
const NAMED = 3

/** The first few names, then how many more: "Hulu, Spotify, iCloud and 2 more". */
export function namesOf(found: RecurringSeries[]): string {
  const names = found.slice(0, NAMED).map((series) => series.name)
  const more = found.length - names.length
  if (more > 0) return `${names.join(', ')} and ${more} more`
  if (names.length === 1) return names[0]!
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1)!}`
}

/** "Acme Insurance, Hulu and Pine Press repeat, about $180 a month, and aren't tracked yet." */
function UntrackedLead({ charges }: { charges: RecurringSeries[] }) {
  const one = charges.length === 1
  return (
    <p>
      {namesOf(charges)} {one ? 'repeats' : 'repeat'} on a schedule, about{' '}
      <Money cents={monthlyCostOf(charges)} /> a month, and {one ? "isn't" : "aren't"} tracked yet,
      so safe to spend holds nothing back for {one ? 'it' : 'them'}. Track {one ? 'it' : 'each'} as
      a bill or a subscription, or say you cancelled it.
    </p>
  )
}

/** What the toast says once a charge is tracked. */
export function trackedMessage(bill: Bill): string {
  return `${bill.name} tracked as ${bill.kind === 'subscription' ? 'a subscription' : 'a bill'}`
}

/** One charge found: what it is and costs, then the choice of how to track it. */
function FoundRow({
  series,
  busy,
  onTrack,
  onIgnore,
  onCancelled,
}: {
  series: RecurringSeries
  busy: boolean
  onTrack: (kind: Kind) => void
  onIgnore: () => void
  onCancelled: () => void
}) {
  const { settings } = useApp()
  return (
    <div className="list-row wrap">
      {/* Wide enough to read on one line; on a phone the choice wraps below it. */}
      <span className="grow stack-sm" style={{ gap: 0, flex: '1 1 14rem' }}>
        <span style={{ fontWeight: 500 }}>{series.name}</span>
        <span className="small muted">
          {series.amountVaries ? 'About ' : ''}
          <Money cents={series.typicalAmountCents} precision="cents" />{' '}
          {BILL_CADENCES[series.cadence].toLowerCase()}, next around{' '}
          {shortDate(series.nextDate, settings.locale)}
        </span>
      </span>
      <span className="row wrap">
        <span role="group" aria-label={`Track ${series.name} as`} className="row wrap">
          <span className="small muted">Track as</span>
          {KINDS.map(({ kind, label }) => (
            <button
              key={kind}
              type="button"
              // The kind its charges suggest stands out, so one tap is usually enough.
              className={kind === series.suggestedKind ? 'btn primary' : 'btn'}
              disabled={busy}
              onClick={() => onTrack(kind)}
            >
              {label}
            </button>
          ))}
        </span>
        <button type="button" className="btn" disabled={busy} onClick={onIgnore}>
          Ignore
        </button>
        {series.suggestedKind === 'subscription' && (
          <button type="button" className="btn" disabled={busy} onClick={onCancelled}>
            I cancelled it
          </button>
        )}
      </span>
    </div>
  )
}

export function FoundCharges() {
  const found = useAction('find_recurring')
  const dismiss = useActionMutation('dismiss_recurring')
  const track = useActionMutation('track_recurring')
  const undo = useActionMutation('delete_bill')
  const [tracked, setTracked] = useState<Bill | null>(null)
  /** The name of the one just said to be cancelled. */
  const [cancelled, setCancelled] = useState<string | null>(null)
  // Stable, so the toast's timer is not restarted by each render.
  const closeToast = useCallback(() => {
    setTracked(null)
    setCancelled(null)
  }, [])
  const charges = chargesIn(found.data ?? [])
  const toast = tracked && (
    <Toast
      key={tracked.id}
      message={trackedMessage(tracked)}
      actionLabel="Undo"
      onAction={() => {
        undo.mutate({ id: tracked.id })
        setTracked(null)
      }}
      onClose={closeToast}
    />
  )
  if (found.error) return <ErrorNote error={found.error} />
  // The toast sits beside the card, so it stays put when tracking the last charge empties it.
  return (
    <>
      {charges.length > 0 && (
        <Card static="list" label="Found in your history" className="stack-sm">
          <h2>Found in your history</h2>
          <UntrackedLead charges={charges} />
          <ErrorNote error={dismiss.error ?? track.error} />
          {charges.map((series) => (
            <FoundRow
              key={series.key}
              series={series}
              busy={track.isPending || dismiss.isPending}
              onTrack={(kind) => track.mutate({ key: series.key, kind }, { onSuccess: setTracked })}
              onIgnore={() => dismiss.mutate({ key: series.key })}
              onCancelled={() =>
                dismiss.mutate(
                  { key: series.key, cancelled: true },
                  { onSuccess: () => setCancelled(series.name) },
                )
              }
            />
          ))}
        </Card>
      )}
      {cancelled && (
        <Toast
          key={cancelled}
          message={`Leeway will warn you if ${cancelled} charges you again`}
          onClose={closeToast}
        />
      )}
      {/* Undo's error takes the toast's place, so it shows even once the card has gone. */}
      {toast || <ErrorNote error={undo.error} />}
    </>
  )
}
