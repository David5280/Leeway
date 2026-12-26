// The page's one answer: the best money move today, said as a sentence with
// its amount, why it is the best, and what is left for fun. When the owner
// has moved the money themselves, it says what their way does instead.

import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { rateWords } from '../../../server/src/domain/playbook/splitCards'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { shortDate } from '../lib/format'
import { settingsPath } from '../pages/settings/paths'
import { Moved } from './Moved'
import { paysDifferently, type Horizon, type Outcome } from './outcome'

type Move = Horizon['now']['moves'][number]

/** The move as an instruction, up to its amount. */
function moveWords(move: Move): string {
  switch (move.kind) {
    case 'cover_overdraft':
      return 'Bring checking back above zero:'
    case 'pay_bill':
      return `Pay ${move.name} now:`
    case 'pay_debt':
      return move.keepsFree ? `Pay off ${move.name}:` : `Pay ${move.name}:`
    case 'save':
      return `Put away for ${move.name}:`
  }
}

/** Whether a move's money is owed or put by, for the color of its amount. */
const toneOf = (move: Move) => (move.kind === 'save' ? 'hz-tone-save' : 'hz-tone-owe')

export function Headline({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const [best, ...rest] = horizon.now.moves
  if (!horizon.now.cashKnown) return <NoChecking />
  if (horizon.now.shortCents > 0) return <Short horizon={horizon} />
  if (paysDifferently(outcome)) return <OwnWay horizon={horizon} outcome={outcome} />
  if (!best) return <NothingToSend horizon={horizon} outcome={outcome} />
  return (
    <header className="hz-headline">
      <h1>
        {moveWords(best)}{' '}
        <span className={toneOf(best)}>
          <Money cents={best.amountCents} precision="cents" />
        </span>
      </h1>
      <p className="hz-why">
        <Why move={best} horizon={horizon} outcome={outcome} />
        {best.extraCents > 0 && (
          <>
            {' '}
            <Money cents={best.extraCents} /> of it had no job until now.
          </>
        )}
        {rest.length > 0 && <NextMove move={rest[0]!} more={rest.length - 1} />}{' '}
        <ForFun horizon={horizon} outcome={outcome} />
      </p>
    </header>
  )
}

/** Why the best move wins, with the day it has to be done by and what it is worth. */
function Why({
  move,
  horizon,
  outcome,
}: {
  move: Move
  horizon: Horizon
  outcome: Outcome
}): ReactNode {
  const { settings } = useApp()
  const debt = horizon.ahead?.facts.debts.find((one) => one.accountId === move.accountId)
  if (move.keepsFree && move.dueDate && debt?.aprBps) {
    return (
      <>
        It costs you no interest yet. Pay it by {shortDate(move.dueDate, settings.locale)} and it
        stays that way. After that it charges {rateWords(debt.aprBps)}.
      </>
    )
  }
  const finish = outcome.finishes.find((one) => one.accountId === move.accountId)
  if (finish) {
    return (
      <>
        It covers part of the statement, and your {shortDate(finish.payday, settings.locale)}{' '}
        paycheck can finish it. Paid by {shortDate(finish.dueDate, settings.locale)}, it costs no
        interest.
      </>
    )
  }
  return (
    <>
      {move.reason}
      {move.yearlyCents > 0 && (
        <>
          {' '}
          That is worth about{' '}
          <strong>
            <Money cents={move.yearlyCents} /> a year
          </strong>
          .
        </>
      )}
    </>
  )
}

/** The move after the best one, and how many more there are. */
function NextMove({ move, more }: { move: Move; more: number }) {
  return (
    <>
      {' '}
      Then{' '}
      <strong>
        <Money cents={move.amountCents} precision="cents" />
      </strong>{' '}
      to {move.name}
      {more > 0 ? `, and ${more} more after it.` : '.'}
    </>
  )
}

/** The fun money the plan protects, in all and a day. */
function ForFun({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const { funCents } = outcome.share
  if (funCents <= 0) return null
  return (
    <strong className="hz-tone-fun">
      <Money cents={funCents} /> is yours for fun,{' '}
      <Money cents={funCents / horizon.payday.daysToSpend} /> a day.
    </strong>
  )
}

/** Once the owner has moved money to or from the cards: what they send now, and what that changes. */
function OwnWay({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  return (
    <header className="hz-headline">
      <h1>
        Your way:{' '}
        <span className="hz-tone-owe">
          <Money cents={outcome.share.toCardsCents} precision="cents" />
        </span>{' '}
        to your debt
      </h1>
      <p className="hz-why">
        <Moved horizon={horizon} outcome={outcome} /> <ForFun horizon={horizon} outcome={outcome} />
      </p>
    </header>
  )
}

/** Without a checking balance there is no telling what can be sent, so it asks for one. */
function NoChecking() {
  return (
    <header className="hz-headline">
      <h1>Leeway can’t see your checking yet</h1>
      <p className="hz-why">
        <Link to={settingsPath('banks')}>Connect it</Link> to get your best move today.
      </p>
    </header>
  )
}

function Short({ horizon }: { horizon: Horizon }) {
  const { settings } = useApp()
  const { now, payday } = horizon
  return (
    <header className="hz-headline">
      <h1>
        You’re{' '}
        <span className="hz-tone-owe">
          <Money cents={now.shortCents} /> short
        </span>{' '}
        before {shortDate(payday.nextPayday, settings.locale)}
      </h1>
      <p className="hz-why">
        Bills, payments due and essentials come to more than checking holds. Hold off on anything
        else until payday, and ask to move a bill if you can.
        {now.moves[0] && <NextMove move={now.moves[0]} more={now.moves.length - 1} />}
      </p>
    </header>
  )
}

function NothingToSend({ horizon, outcome }: { horizon: Horizon; outcome: Outcome }) {
  const { settings } = useApp()
  const { funCents, unplannedCents } = outcome.share
  const cents = funCents + unplannedCents
  return (
    <header className="hz-headline">
      <h1>
        Every bill and payment is covered
        {cents > 0 && (
          <>
            .{' '}
            <span className="hz-tone-fun">
              <Money cents={cents} />
            </span>{' '}
            is yours
          </>
        )}
      </h1>
      <p className="hz-why">
        Nothing needs sending until {shortDate(horizon.payday.nextPayday, settings.locale)}.
      </p>
    </header>
  )
}
