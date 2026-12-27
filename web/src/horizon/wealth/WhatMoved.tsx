// "What moved it": the change in net worth taken apart, each part a bar that
// starts where the last one ended, from what the owner was worth to what they
// are worth now. A rising market can hide cards that grow, so the change
// without the market is said first. Not there without investments.

import { useId } from 'react'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { longDate } from '../../lib/format'
import { movesOf, type Move, type WorthMoves } from './moves'

export function WhatMoved() {
  const { data } = useAction('get_worth_moves')
  const { settings } = useApp()
  const title = useId()
  if (!data) return null
  return (
    <section className="hz-block" aria-labelledby={title}>
      <h2 id={title}>What moved it</h2>
      <p>
        <MarketOrYou moves={data} />
      </p>
      <ul className="hz-moves">
        <li>
          <span>{longDate(data.since, settings.locale)}</span>
          <strong>
            <Money cents={data.beforeCents} />
          </strong>
        </li>
        {movesOf(data).map((move) => (
          <MoveRow key={move.name} move={move} />
        ))}
        <li>
          <span>Today</span>
          <strong>
            <Money cents={data.nowCents} />
          </strong>
        </li>
      </ul>
    </section>
  )
}

/** Who did it: "The market added $4,000. Without it you would be worth $1,000 less than then." */
function MarketOrYou({
  moves: { beforeCents, nowCents, marketCents, unseenDeposits },
}: {
  moves: WorthMoves
}) {
  const without = nowCents - beforeCents - marketCents
  return (
    <>
      The market {marketCents < 0 ? 'took' : 'added'}{' '}
      <strong className={marketCents < 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
        <Money cents={Math.abs(marketCents)} />
      </strong>
      {unseenDeposits && ', counting anything put in that your bank doesn’t show'}. Everything else{' '}
      {without === 0 ? (
        'came out even.'
      ) : (
        <>
          left you{' '}
          <strong className={without < 0 ? 'hz-tone-owe' : 'hz-tone-save'}>
            <Money cents={Math.abs(without)} /> {without < 0 ? 'behind' : 'ahead'}
          </strong>
          .
        </>
      )}
    </>
  )
}

function MoveRow({ move: { name, cents, fromPercent, widthPercent } }: { move: Move }) {
  return (
    <li className={cents < 0 ? 'hz-owe' : 'hz-save'}>
      <span>{name}</span>
      <strong>
        <Money cents={cents} sign="change" />
      </strong>
      <span className="hz-move-lane" aria-hidden="true">
        <span
          className="hz-bar"
          style={{ marginLeft: `${fromPercent}%`, width: `${widthPercent}%` }}
        />
      </span>
    </li>
  )
}
