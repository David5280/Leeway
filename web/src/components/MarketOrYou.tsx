// Who changed net worth, for Wealth in both looks: a rising market can hide
// cards that grow, so the change without the market is said beside it. Each
// look passes the classes it colors a gain and a loss with.

import type { WorthMoves } from '../lib/worthMoves'
import { Money } from './design/Money'

/** "The market added $4,000. Without it, you would be $1,000 behind where you were." */
export function MarketOrYou({
  moves: { beforeCents, nowCents, marketCents, unseenDeposits },
  up,
  down,
}: {
  moves: WorthMoves
  up: string
  down: string
}) {
  const without = nowCents - beforeCents - marketCents
  return (
    <>
      The market {marketCents < 0 ? 'took' : 'added'}{' '}
      <strong className={marketCents < 0 ? down : up}>
        <Money cents={Math.abs(marketCents)} />
      </strong>
      {unseenDeposits && ', counting anything put in that your bank doesn’t show'}. Without it, you
      would be{' '}
      {without === 0 ? (
        'right where you were.'
      ) : (
        <>
          <strong className={without < 0 ? down : up}>
            <Money cents={Math.abs(without)} /> {without < 0 ? 'behind' : 'ahead of'}
          </strong>{' '}
          where you were.
        </>
      )}
    </>
  )
}
