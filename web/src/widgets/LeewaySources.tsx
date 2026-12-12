// Beside Home's lead figure, the two limits it is the lesser of, drawn as two
// bars on one scale: what the paycheck plan (or, before one is kept, the
// budgets) has left to spend, and what is safe to spend
// from checking once the bills before payday and the money plan are set
// aside. The one that sets the figure is drawn in the accent and bold, so
// the owner sees at a glance why their leeway is what it is, and how much
// room the other one leaves. It sits inside the card's button, so it is
// built of spans, and its bars are hidden from screen readers: the words
// beside them already say each amount.

import type { Budget } from '../api/client'
import { Money } from '../components/design/Money'
import { Progress } from '../components/ui'
import { shareOf } from './TabVisuals'

type Spendable = NonNullable<Budget['spendable']>

/** One limit: its name, its amount, and whether it is the one that sets the figure. */
interface Limit {
  name: string
  cents: number
  sets: boolean
}

/**
 * The two limits, or null when there are not two to compare: no plan or
 * budget, no checking balance, or the room already overspent, where the card
 * shows what overspent it instead (LeewayOver.tsx).
 */
export function leewayLimits(spendable: Spendable | null | undefined): Limit[] | null {
  if (!spendable || !spendable.cashKnown) return null
  const plan = spendable.planLeftCents !== null
  const roomLeft = spendable.planLeftCents ?? spendable.budgetLeftCents
  if (roomLeft === null || roomLeft < 0) return null
  return [
    {
      name: plan ? 'Left in your paycheck plan' : 'Left in budgets',
      cents: roomLeft,
      sets: spendable.limitedBy === (plan ? 'plan' : 'budget'),
    },
    { name: 'Safe in checking', cents: spendable.safeCents, sets: spendable.limitedBy === 'cash' },
  ]
}

export function LeewaySources({ spendable }: { spendable: Spendable | null | undefined }) {
  const limits = leewayLimits(spendable)
  if (!limits) return null
  const scale = Math.max(...limits.map((limit) => limit.cents))
  return (
    <span className="leeway-sources">
      {limits.map((limit) => (
        <span key={limit.name} className={limit.sets ? 'leeway-limit sets' : 'leeway-limit'}>
          <span className="row-between small">
            <span>
              {limit.name}
              {limit.sets && <span className="sets-tag"> sets your leeway</span>}
            </span>
            <Money cents={limit.cents} />
          </span>
          <Progress
            percent={shareOf(limit.cents, scale)}
            color={limit.sets ? 'var(--accent)' : 'var(--muted)'}
            decorative
          />
        </span>
      ))}
    </span>
  )
}
