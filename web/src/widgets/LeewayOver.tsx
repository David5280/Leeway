// Beside Home's lead figure once the budget is overspent: where the money
// went, so the owner sees what took it over rather than only how far. One
// bar holds everything spent, split into what went to categories with a
// budget and what went where none is set, with a tick at the budget's total:
// whatever runs past the tick is the overspend. Under it, each part names its
// biggest pieces: the categories past their own budget, and the biggest
// spending with no budget (lib/overBudget.ts works them out). It sits inside
// the card's button, so it is built of spans, and the bar is hidden from
// screen readers: the words under it already say each amount.

import { Fragment, type ReactNode } from 'react'
import type { Budget } from '../api/client'
import { Money } from '../components/design/Money'
import { overBudget, type NamedAmount } from '../lib/overBudget'
import { shareOf } from './TabVisuals'

/** "Insurance $335, Alcohol $133": each name with its amount, in order. */
function Names({ lead, items }: { lead?: string; items: NamedAmount[] }) {
  if (items.length === 0) return null
  return (
    <span className="small muted">
      {lead}
      {items.map((item, i) => (
        <Fragment key={item.name}>
          {i > 0 && ', '}
          {item.name} <Money cents={item.cents} />
        </Fragment>
      ))}
    </span>
  )
}

/** One part of the bar in words: its dot, its name and amount, then its biggest pieces. */
function Part({
  tone,
  name,
  amount,
  children,
}: {
  tone: 'in' | 'none'
  name: string
  amount: ReactNode
  children: ReactNode
}) {
  return (
    <span className="over-part">
      <span className="row-between small">
        <span>
          <span className={`over-dot ${tone}`} aria-hidden="true" />
          {name}
        </span>
        <span>{amount}</span>
      </span>
      {children}
    </span>
  )
}

export function LeewayOver({ budget }: { budget: Budget }) {
  const over = overBudget(budget)
  const spentCents = over.inBudgetsCents + over.noBudgetCents
  // One scale for the bar and the tick: whichever is larger, spent or budgeted.
  const scale = Math.max(spentCents, over.budgetedCents)
  return (
    <span className="leeway-over">
      <span className="small muted">
        Where the <Money cents={spentCents} /> went
      </span>
      <span className="over-bar" aria-hidden="true">
        <span
          className="over-seg in"
          style={{ width: `${shareOf(over.inBudgetsCents, scale)}%` }}
        />
        <span
          className="over-seg none"
          style={{ width: `${shareOf(over.noBudgetCents, scale)}%` }}
        />
        <span className="tick" style={{ left: `${shareOf(over.budgetedCents, scale)}%` }} />
      </span>
      <Part
        tone="in"
        name="In budgets"
        amount={
          <>
            <Money cents={over.inBudgetsCents} /> of <Money cents={over.budgetedCents} />
          </>
        }
      >
        <Names lead="Over: " items={over.overCategories} />
      </Part>
      {over.noBudgetCents > 0 && (
        <Part tone="none" name="No budget set" amount={<Money cents={over.noBudgetCents} />}>
          <Names items={over.topNoBudget} />
        </Part>
      )}
    </span>
  )
}
