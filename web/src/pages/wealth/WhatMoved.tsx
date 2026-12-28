// Wealth's "What moved it": the change the trend above shows, taken apart, each
// part a bar that starts where the last one ended. The market's part is told
// from the owner's own, and when what is owed grew, the way to clear it is a
// tap away. Not there without investments: the change is then all the owner's.

import { Link } from 'react-router-dom'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { MarketOrYou } from '../../components/MarketOrYou'
import { useApp } from '../../lib/app'
import { longDate } from '../../lib/format'
import { movesOf, type Move } from '../../lib/worthMoves'
import { paths } from '../../routes'

export function WhatMovedCard() {
  const { settings } = useApp()
  const moves = useAction('get_worth_moves').data
  if (!moves) return null
  return (
    <Card static="chart" label="What moved it" className="stack-sm">
      <SectionHead icon="growth" title="What moved it" />
      <p>
        <MarketOrYou moves={moves} up="money-in" down="money-problem" />
      </p>
      <ul className="payoff-rows">
        <End name={longDate(moves.since, settings.locale)} cents={moves.beforeCents} />
        {movesOf(moves).map((move) => (
          <Step key={move.name} move={move} />
        ))}
        <End name="Today" cents={moves.nowCents} />
      </ul>
      {moves.owedCents < 0 && <Link to={paths.cardPayoff()}>See what clears your debts</Link>}
    </Card>
  )
}

/** Where the line starts or ends. */
function End({ name, cents }: { name: string; cents: number }) {
  return (
    <li className="payoff-row">
      <span className="payoff-name">{name}</span>
      <strong>
        <Money cents={cents} />
      </strong>
    </li>
  )
}

function Step({ move: { name, cents, fromPercent, widthPercent } }: { move: Move }) {
  const tone = cents < 0 ? 'problem' : 'in'
  return (
    <li className="payoff-row">
      <span>{name}</span>
      <Money cents={cents} sign="change" tone={tone} />
      <span className="payoff-track" aria-hidden="true">
        <span
          className={`move-step move-${tone}`}
          style={{ marginLeft: `${fromPercent}%`, width: `${widthPercent}%` }}
        />
      </span>
    </li>
  )
}
