// "What to pay with": a card that carries a balance charges on every new
// purchase from the day it is made, which no statement points out. This says
// which way to pay costs nothing now, what the usual month on the others
// costs in a year, and draws that month card by card. Not there while every
// card is free, as then it makes no difference.

import type { ReactNode } from 'react'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { shortDate } from '../../lib/format'
import { freeWays, type PayWith } from '../payWith'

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
  const use = freeWays(ways)
  return (
    <>
      <p className="hz-lately-said">
        <strong>{use ? `Use ${use} for now` : 'Every card you have charges from day one'}</strong>
      </p>
      <p>
        A card that carries a balance charges interest on new purchases from the day you make them.
        {ways.yearlyCents > 0 && (
          <>
            {' '}
            What you usually put there costs at least{' '}
            <strong className="hz-tone-owe">
              <Money cents={ways.yearlyCents} /> a year
            </strong>
            , even if you pay each month’s off by its end.
          </>
        )}
      </p>
      {ways.free.length > 0 && (
        <p className="hz-lately-next">
          A free card stays free only while you pay its whole statement, so put on it what you can
          cover.
        </p>
      )}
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
          <Card key={card.accountId} card={card} most={most} tone="hz-owe">
            {card.perHundredCents === null ? (
              'Charges from day one. Add its rate below to see what that costs.'
            ) : (
              <>
                Charges from day one: <Money cents={card.perHundredCents} precision="cents" /> a
                month on each $100
              </>
            )}
          </Card>
        ))}
        {free.map((card) => (
          <Card key={card.accountId} card={card} most={most} tone="hz-save">
            <FreeWhile card={card} />
          </Card>
        ))}
      </ul>
      <p className="hz-hint">Most cards work this way. Points aren’t counted.</p>
    </div>
  )
}

function Card({
  card: { name, monthlyCents },
  most,
  tone,
  children,
}: {
  card: PayWith['charging'][number] | PayWith['free'][number]
  most: number
  tone: string
  children: ReactNode
}) {
  return (
    <li>
      <span>{name}</span>
      <strong>
        <Money cents={monthlyCents} />
      </strong>
      <span
        className={`hz-bar ${tone}`}
        style={{ width: `${(monthlyCents / most) * 100}%` }}
        aria-hidden="true"
      />
      <small>{children}</small>
    </li>
  )
}

/** What keeps a card free: its open statement by a date, or each one as it comes. */
function FreeWhile({ card: { statementCents, payBy } }: { card: PayWith['free'][number] }) {
  const { locale } = useApp().settings
  if (payBy === null) return 'Free while you pay each statement in full'
  return (
    <>
      Free if you pay <Money cents={statementCents} precision="cents" /> by{' '}
      {shortDate(payBy, locale)}
    </>
  )
}
