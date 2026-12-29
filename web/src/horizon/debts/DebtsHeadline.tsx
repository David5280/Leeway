// Debts' one answer: the month they are gone, at the pace picked, then what
// that takes a month and in interest. Loans too cheap to rush are said apart.

import { LOW_RATE_BPS } from '../../../../server/src/domain/playbook/split'
import type { YearlyCost } from '../../../../server/src/domain/retirement/freeMoney'
import { plural } from '../../../../server/src/lib/words'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { CostsOnTheWay } from '../../lib/CostsOnTheWay'
import { monthYear } from '../../lib/format'
import { useDoneDate } from '../../lib/useDoneDate'
import { owedAfter, type joiningOf, type DebtRow, type DebtsAhead } from './payoff'
import { Answer } from '../PageAnswer'

/** Paying a debt early is worth it from this rate up, in percent. */
const COSTLY = LOW_RATE_BPS / 100

export function DebtsHeadline({
  today,
  now,
  rows,
  joining,
  costs,
}: {
  today: string
  now: DebtsAhead
  rows: DebtRow[]
  /** Loans that end on the way, their payments then going here. */
  joining: ReturnType<typeof joiningOf>
  /** Yearly costs paid on the way. */
  costs: YearlyCost[]
}) {
  const doneDate = useDoneDate(today)
  const scheduled = rows.filter((row) => row.place === null)
  const all = scheduled.length === 0
  const owed = <Money cents={owedAfter(now, 0)} />
  if (now.months === 0) {
    return (
      <Answer title={<>{all ? 'You are debt free' : 'Your costly debt is gone'} today</>}>
        Once you send this paycheck’s payment, the {owed} you owe is paid off.{' '}
        <Scheduled rows={scheduled} />
      </Answer>
    )
  }
  const paid = (
    <>
      You owe {owed} on {plural(now.debts.length, 'debt')}
      {!all && ` charging ${COSTLY}% or more`}. At <Money cents={now.monthlyCents} /> a month
    </>
  )
  if (now.months === null) {
    return (
      <Answer title={<span className="hz-tone-owe">This pace never gets there</span>}>
        {paid}, interest grows about as fast as you pay. Slide it up until a date shows.
      </Answer>
    )
  }
  return (
    <Answer
      title={
        <>
          {all ? 'Debt free in' : 'Your costly debt is gone in'}{' '}
          <span className="hz-tone-save">{doneDate(now.months)}</span>
        </>
      }
    >
      {paid}, interest takes{' '}
      <strong>
        <Money cents={now.totalInterestCents} />
      </strong>{' '}
      on the way.{' '}
      {joining.map(({ name, monthlyCents, inMonths }) => (
        <span key={name}>
          Once {name} ends in {doneDate(inMonths)}, its <Money cents={monthlyCents} /> joins
          in.{' '}
        </span>
      ))}
      <CostsOnTheWay costs={costs} today={today} />
      <Scheduled rows={scheduled} />
    </Answer>
  )
}

/** The loans too cheap to rush, each to its last payment. */
function Scheduled({ rows }: { rows: DebtRow[] }) {
  const { settings } = useApp()
  return rows.map(({ id, name, goneIn }) => (
    <span key={id}>
      {name} runs on its own schedule
      {goneIn ? ` until ${monthYear(goneIn, settings.locale)}` : ''}.{' '}
    </span>
  ))
}

/** Without a debt to pay early: that there is none, or what is still needed to plan it. */
export function OwedOnly({ planned, rows }: { planned: boolean; rows: DebtRow[] }) {
  const owedCents = rows.reduce((sum, row) => sum + row.owedCents, 0)
  if (rows.length === 0) {
    return (
      <Answer title="You have no debt to pay down">
        Every free dollar can go to your goals and to fun.
      </Answer>
    )
  }
  if (!planned) {
    return (
      <Answer
        title={
          <>
            You owe{' '}
            <span className="hz-tone-owe">
              <Money cents={owedCents} />
            </span>
          </>
        }
      >
        These are the dates paying only the minimums gets to. Once Leeway knows your pay and your
        spending, it plans something faster here.
      </Answer>
    )
  }
  return (
    <Answer title="Nothing you owe is worth rushing">
      Every debt you have charges under {COSTLY}%. Paying them on schedule leaves more for your
      goals.
    </Answer>
  )
}
