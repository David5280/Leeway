// "What to pay with": a card that carries a balance charges on every new
// purchase from the day it is made, which no statement points out. This says
// which way to pay costs nothing now, what the usual month on the others
// costs in a year, and draws that month card by card. Not there while every
// card is free, as then it makes no difference.

import { useAction } from '../../api/hooks'
import {
  BillsToSwitch,
  ChargesFromDayOne,
  FREE_CARD_NOTE,
  FreeWhile,
  WhyItMatters,
} from '../../components/PayWithWords'
import { payWithWords, type PayWith } from '../../lib/payWith'
import { SideRow } from './SideRow'

export function WhatToPayWith() {
  const ways = useAction('get_pay_with').data
  if (!ways || ways.charging.length === 0) return null
  return (
    <section className="hz-wide hz-lately" aria-labelledby="pay-with">
      <div>
        <h2 id="pay-with">What to pay with</h2>
        <Answer ways={ways} />
      </div>
      <UsualMonth ways={ways} />
    </section>
  )
}

function Answer({ ways }: { ways: PayWith }) {
  return (
    <>
      <p className="hz-lately-said">
        <strong>{payWithWords(ways)}</strong>
      </p>
      <p>
        <WhyItMatters yearlyCents={ways.yearlyCents} tone="hz-tone-owe" />
      </p>
      <BillsToSwitch ways={ways} />
      {ways.free.length > 0 && <p className="hz-lately-next">{FREE_CARD_NOTE}</p>}
    </>
  )
}

/** A usual month of purchases, card by card on one scale, with what each costs. */
function UsualMonth({ ways: { charging, free } }: { ways: PayWith }) {
  const most = Math.max(1, ...[...charging, ...free].map((card) => card.monthlyCents))
  return (
    <div>
      <p className="hz-hint">What a usual month puts on each, the holidays aside.</p>
      <ul className="hz-side">
        {charging.map((card) => (
          <SideRow
            key={card.accountId}
            name={card.name}
            cents={card.monthlyCents}
            most={most}
            tone="hz-owe"
          >
            <ChargesFromDayOne card={card} />
          </SideRow>
        ))}
        {free.map((card) => (
          <SideRow
            key={card.accountId}
            name={card.name}
            cents={card.monthlyCents}
            most={most}
            tone="hz-save"
          >
            <FreeWhile card={card} />
          </SideRow>
        ))}
      </ul>
      <p className="hz-hint">Most cards work this way. Points aren’t counted.</p>
    </div>
  )
}
