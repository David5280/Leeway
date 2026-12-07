// Repeating charges found in history and not tracked yet, each one tap from
// being tracked as a bill or a subscription: the owner picks which right on
// the row, with the kind the charges suggest drawn first. The bill takes the
// name, usual amount, due day, cadence and account found (track_recurring),
// and a toast offers Undo. It can be changed afterwards like any other.
// Above them, the first few by name and what they come to a month, since
// safe to spend holds nothing back for a charge until it is tracked.
// Subscriptions shows only the ones that read like subscriptions, with its
// own words above them (subscriptions/FoundSubscriptions.tsx).

import { useCallback, useState, type ReactNode } from 'react'
import { convertCadence } from '../../../../server/src/lib/periods'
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

/** What the charges come to a month, whatever each one's cadence. */
export function monthlyCents(found: RecurringSeries[]): number {
  return found.reduce(
    (sum, series) => sum + convertCadence(series.typicalAmountCents, series.cadence, 'month'),
    0,
  )
}

/** "Geico, Affirm and Zwift repeat, about $480 a month, and aren't tracked yet." */
function UntrackedLead({ charges }: { charges: RecurringSeries[] }) {
  const one = charges.length === 1
  return (
    <p>
      {namesOf(charges)} {one ? 'repeats' : 'repeat'} on a schedule, about{' '}
      <Money cents={monthlyCents(charges)} /> a month, and {one ? "isn't" : "aren't"} tracked yet,
      so safe to spend holds nothing back for {one ? 'it' : 'them'}. Track {one ? 'it' : 'each'} as
      a bill or a subscription.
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
}: {
  series: RecurringSeries
  busy: boolean
  onTrack: (kind: Kind) => void
  onIgnore: () => void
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
      </span>
    </div>
  )
}

export function FoundCharges({
  only,
  lead,
}: {
  /** Only the charges that read as this kind; every charge when left out. */
  only?: Kind
  /** What the card says above the charges, in place of its usual words. */
  lead?: (charges: RecurringSeries[]) => ReactNode
} = {}) {
  const found = useAction('find_recurring')
  const dismiss = useActionMutation('dismiss_recurring')
  const track = useActionMutation('track_recurring')
  const undo = useActionMutation('delete_bill')
  const [tracked, setTracked] = useState<Bill | null>(null)
  // Stable, so the toast's timer is not restarted by each render.
  const closeToast = useCallback(() => setTracked(null), [])
  // Paychecks show up here too; they shape the payday, not the bills.
  const charges =
    found.data?.filter((s) => s.direction === 'out' && (!only || s.suggestedKind === only)) ?? []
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
          {lead ? lead(charges) : <UntrackedLead charges={charges} />}
          <ErrorNote error={dismiss.error ?? track.error} />
          {charges.map((series) => (
            <FoundRow
              key={series.key}
              series={series}
              busy={track.isPending || dismiss.isPending}
              onTrack={(kind) => track.mutate({ key: series.key, kind }, { onSuccess: setTracked })}
              onIgnore={() => dismiss.mutate({ key: series.key })}
            />
          ))}
        </Card>
      )}
      {/* Undo's error takes the toast's place, so it shows even once the card has gone. */}
      {toast || <ErrorNote error={undo.error} />}
    </>
  )
}
