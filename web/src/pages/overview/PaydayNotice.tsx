// The payday notice at the top of the dashboard. In the last days before a
// payday (ahead on the server), one card says the paycheck is coming and
// where it will go, as four jobs (paydayJobs.ts). For the few days after it
// (justPaid), it says the paycheck is here, with what was left of the last
// one; the new one's plan is Home's own card just below (HomePlan.tsx).
// Either way the card opens Plan, where the playbook is. Nothing at all
// otherwise, and nothing if the playbook cannot be read: it is a nudge.

import type { Playbook } from '../../api/client'
import { usePaydayPlaybook } from '../../api/playbook'
import { ShareRows, ShareStrip } from '../../components/charts/ShareStrip'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { useApp } from '../../lib/app'
import { daysBetween } from '../../lib/dates'
import { weekdayName } from '../../lib/format'
import { paths } from '../../routes'
import { showsPlan } from './homePlanText'
import { jobParts } from './paydayJobs'

type Ahead = NonNullable<Playbook['ahead']>

/** The title for the day it is: "It's payday", then "Payday was yesterday" or "Payday was Friday". */
export function paydayTitle(playbook: Pick<Playbook, 'lastPayday' | 'today'>, locale: string) {
  const { lastPayday, today } = playbook
  if (lastPayday === null) return "It's payday"
  const daysSince = daysBetween(lastPayday, today)
  if (daysSince <= 0) return "It's payday"
  // The notice lasts only a few days, so the weekday alone is never unclear.
  return daysSince === 1 ? 'Payday was yesterday' : `Payday was ${weekdayName(lastPayday, locale)}`
}

/** When the next paycheck lands, in a word: "tomorrow", or its weekday two days out. */
export function landsOn(today: string, payday: string, locale: string) {
  // Ahead lasts only two days, so the weekday alone is never unclear.
  return daysBetween(today, payday) <= 1 ? 'tomorrow' : weekdayName(payday, locale)
}

export function PaydayNotice() {
  const data = usePaydayPlaybook().data
  if (data?.justPaid) return <JustPaid playbook={data} />
  if (data?.ahead) return <PaydayAhead today={data.today} ahead={data.ahead} />
  return null
}

/** The paycheck that just landed: what was left of the last one, and this one's plan. */
function JustPaid({ playbook }: { playbook: Playbook }) {
  const { settings } = useApp()
  const left = playbook.closeOut?.leftoverCents ?? 0
  return (
    <Card to={paths.plan()} label="Payday" className="stack-xs">
      <SectionHead icon="moneyIn" title={paydayTitle(playbook, settings.locale)} />
      <p className="small">
        {left > 0 && (
          <>
            You had{' '}
            <b>
              <Money cents={left} tone="in" />
            </b>{' '}
            left from your last paycheck.{' '}
          </>
        )}
        {showsPlan(playbook)
          ? 'Your plan for this one is just below.'
          : 'See what this one covers.'}
      </p>
    </Card>
  )
}

/** The paycheck about to land, and where it will go once it does. */
function PaydayAhead({ today, ahead }: { today: string; ahead: Ahead }) {
  const { settings } = useApp()
  const when = landsOn(today, ahead.payday, settings.locale)
  return (
    <Card to={paths.plan()} label="Payday" className="stack-xs">
      <SectionHead icon="moneyIn" title={`Payday ${when}`} />
      <p className="small">
        Your{' '}
        <b>
          <Money cents={ahead.paycheckCents} tone="in" />
        </b>{' '}
        paycheck lands {when}. <CarriedCash cents={ahead.carriedCents} />
      </p>
      <JobShares jobs={ahead.jobs} />
    </Card>
  )
}

/**
 * What the rows below share out: the paycheck alone, or with the cash
 * checking holds already, which makes them add up to more than the paycheck.
 */
function CarriedCash({ cents }: { cents: number }) {
  if (cents === 0) return 'Here is where it will go.'
  const amount = (
    <b>
      <Money cents={Math.abs(cents)} />
    </b>
  )
  return cents > 0 ? (
    <>With {amount} already in checking, here is where it will go.</>
  ) : (
    <>With checking {amount} overdrawn, here is where it will go.</>
  )
}

/** The plan's jobs as one strip and a row for each; nothing when there are none. */
function JobShares({ jobs }: { jobs: Playbook['jobs'] }) {
  const parts = jobParts(jobs)
  if (parts.length === 0) return null
  return (
    <>
      <ShareStrip parts={parts} />
      <ShareRows parts={parts} />
    </>
  )
}
