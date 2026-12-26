// Bills' one answer: what has to leave checking before payday and whether it
// is covered, then the paycheck with the most to pay after it.

import type { CashFlow } from '../../api/client'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { dueWords } from '../../lib/billsDue'
import { dayLabel, shortDate } from '../../lib/format'
import { shareText } from '../../lib/money'
import { BelowZeroWarning } from '../../pages/plan/BelowZeroWarning'
import { heaviest, type Weeks } from './weeks'

export function BillsHeadline({ flow, weeks }: { flow: CashFlow; weeks: Weeks }) {
  const { settings } = useApp()
  const payday = dayLabel(flow.nextPayday, settings.locale)
  return (
    <header className="hz-headline">
      {flow.billsDueCents > 0 ? (
        <h1>
          <span className="hz-tone-owe">
            <Money cents={flow.billsDueCents} />
          </span>{' '}
          in {dueWords(flow.billsDue)} before {payday}
        </h1>
      ) : (
        <h1>Nothing is due before {payday}</h1>
      )}
      <p className="hz-why">
        <Covered flow={flow} /> <Heaviest weeks={weeks} />
      </p>
      <BelowZeroWarning flow={flow} />
    </header>
  )
}

/** Whether checking holds what is due; a dip below zero is the warning's to say. */
function Covered({ flow }: { flow: CashFlow }) {
  const { settings } = useApp()
  if (!flow.cashKnown || flow.belowZero || flow.billsDueCents === 0) return null
  const { cents, date } = flow.lowest
  return (
    <>
      Checking covers {flow.billsDue.length === 1 ? 'it' : 'them'}. At its lowest it holds{' '}
      <strong>
        <Money cents={cents} />
      </strong>
      , on {shortDate(date, settings.locale)}.
    </>
  )
}

/** The paycheck that has the most to pay, so bigger buys can wait for another one. */
function Heaviest({ weeks }: { weeks: Weeks }) {
  const { settings } = useApp()
  const paycheck = heaviest(weeks)
  if (!paycheck) return null
  return (
    <>
      Your {shortDate(paycheck.payday, settings.locale)} paycheck has the most to pay:{' '}
      <strong>{shareText(paycheck.share)}</strong> of it leaves for bills.
    </>
  )
}
