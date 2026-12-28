// The blocks the owner can put under Home's picture, each by the name it goes
// by while they arrange them.

import type { ReactNode } from 'react'
import type { HomeBlock } from '../../../../server/src/domain/homeBlocks'
import { addDays } from '../../lib/dates'
import { SummaryBody } from '../../widgets/Summary'
import { BestMoves } from '../BestMoves'
import { GoalList } from '../GoalList'
import { NextDollar } from '../NextDollar'
import type { Horizon, Outcome } from '../outcome'
import { Purchases } from '../spending/Purchases'
import { Unusual } from '../Unusual'
import { KeptMonths } from '../wealth/KeptMonths'
import { MadeOf } from '../wealth/MadeOf'

/** What Home has worked out already, for the blocks that follow what the owner drags. */
export interface BlockProps {
  horizon: Horizon
  outcome: Outcome
  onOrder: (order: string[]) => void
}

export interface Block {
  name: string
  draw: (props: BlockProps) => ReactNode
}

/** How far back the latest purchases reach. */
const PURCHASE_DAYS = 30

export const BLOCKS: Record<HomeBlock, Block> = {
  best_moves: { name: 'Money you could keep', draw: () => <BestMoves /> },
  next_dollar: {
    name: 'What your next $100 does',
    draw: ({ horizon }) => <NextDollar nextDollar={horizon.nextDollar} />,
  },
  goals: {
    name: 'Your list, in your order',
    draw: (props) => props.outcome.ahead && <GoalList {...props} />,
  },
  unusual: {
    name: 'Holidays and one-offs',
    draw: () => <Unusual />,
  },
  months: { name: 'What each month left you', draw: () => <KeptMonths /> },
  made_of: { name: 'What it’s made of', draw: () => <MadeOf /> },
  purchases: {
    name: 'Your latest purchases',
    draw: ({ horizon }) => <Purchases day={null} since={addDays(horizon.today, -PURCHASE_DAYS)} />,
  },
  summary: {
    name: 'In a few words',
    draw: () => (
      <section className="hz-block" aria-labelledby="summary">
        <h2 id="summary">In a few words</h2>
        <SummaryBody />
      </section>
    ),
  },
}
