// "What to pay with" on paying off your debts: a card that carries a balance
// charges on every new purchase from the day it is made, which no statement
// points out. This says which way to pay costs nothing now, what the usual
// month on the others costs in a year, and draws that month card by card. Not
// there while every card is free, as then it makes no difference.

import type { CSSProperties, ReactNode } from 'react'
import { useAction } from '../../../api/hooks'
import { Card } from '../../../components/design/Card'
import { Money } from '../../../components/design/Money'
import { SectionHead } from '../../../components/design/SectionHead'
import {
  BillsToSwitch,
  ChargesFromDayOne,
  FREE_CARD_NOTE,
  FreeWhile,
  WhyItMatters,
} from '../../../components/PayWithWords'
import { payWithWords } from '../../../lib/payWith'

export function WhatToPayWithCard() {
  const ways = useAction('get_pay_with').data
  if (!ways || ways.charging.length === 0) return null
  const { charging, free, yearlyCents } = ways
  const most = Math.max(1, ...[...charging, ...free].map((card) => card.monthlyCents))
  return (
    <Card static="chart" label="What to pay with" className="stack-sm">
      <SectionHead icon="wallet" title="What to pay with" />
      <p className="direction-answer">{payWithWords(ways)}</p>
      <p>
        <WhyItMatters yearlyCents={yearlyCents} tone="warn" />
      </p>
      <BillsToSwitch ways={ways} />
      <span className="small muted">What a usual month puts on each, the holidays aside.</span>
      <ul className="payoff-rows">
        {charging.map((card) => (
          <CardRow key={card.accountId} card={card} most={most} tone="problem">
            <ChargesFromDayOne card={card} />
          </CardRow>
        ))}
        {free.map((card) => (
          <CardRow key={card.accountId} card={card} most={most} tone="in">
            <FreeWhile card={card} />
          </CardRow>
        ))}
      </ul>
      <span className="small muted">
        {free.length > 0 && `${FREE_CARD_NOTE} `}Most cards work this way. Points aren’t counted.
      </span>
    </Card>
  )
}

function CardRow({
  card: { name, monthlyCents },
  most,
  tone,
  children,
}: {
  card: { name: string; monthlyCents: number }
  most: number
  /** Red for a card that charges from day one, green for a free one. */
  tone: 'problem' | 'in'
  children: ReactNode
}) {
  const width: CSSProperties = { width: `${(monthlyCents / most) * 100}%` }
  return (
    <li className="cost-row">
      <span className="payoff-name">{name}</span>
      <Money cents={monthlyCents} />
      <span className="payoff-track" aria-hidden="true">
        <span className={`move-step move-${tone}`} style={width} />
      </span>
      <span className="small muted">{children}</span>
    </li>
  )
}
