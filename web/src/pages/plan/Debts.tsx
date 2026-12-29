// Every debt on Paying off your debts: the terms of each card and loan, and
// how fast each order of paying extra clears them all, loans included. The
// order the owner's plan follows is set once, in Extra goes first to beside
// it, and marked here; this only compares. A loan no bank sends, like one
// from family, is added here by hand.

import { Card } from '../../components/design/Card'
import { keepPreviousData } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { DebtPlans } from '../../api/client'
import { useAction } from '../../api/hooks'
import { LeftOutCard } from '../../components/LeftOutCard'
import { LoadingOrError, Setting } from '../../components/ui'
import { AmountNote, useAmountField } from '../../components/AmountNote'
import { isCounted, isOwed } from '../../lib/accounts'
import { useApp } from '../../lib/app'
import { CostsOnTheWay } from '../../lib/CostsOnTheWay'
import { isoDaysAgo } from '../../lib/dates'
import { monthYear, parseMoney } from '../../lib/format'
import { useDebounced } from '../../lib/useDebounced'
import { DebtTerms } from './DebtTerms'
import { AddLoanForm } from './owned/AddLoanForm'
import { durationText } from './text'
import { Money } from '../../components/design/Money'
import { settingsPath } from '../settings/paths'

type Strategy = 'avalanche' | 'snowball' | 'minimumsOnly'

/** Each order of paying extra, named as Extra goes first to names it, then minimums alone. */
const STRATEGIES = [
  {
    value: 'avalanche',
    label: 'Highest rate first',
    about: 'Extra goes to the highest interest rate first, which costs the least.',
  },
  {
    value: 'snowball',
    label: 'Smallest balance first',
    about: 'Extra goes to the smallest balance first, so a debt is cleared sooner.',
  },
  { value: 'minimumsOnly', label: 'Minimums only', about: 'Only the required payments.' },
] as const

/** One order's result: when it is all paid off and the interest it costs; the owner's is marked. */
function StrategyTile({
  plans,
  strategy,
  yours,
}: {
  plans: DebtPlans
  strategy: Strategy
  yours: boolean
}) {
  const { settings } = useApp()
  const plan = plans[strategy]
  const { label } = STRATEGIES.find((s) => s.value === strategy)!
  return (
    <div
      className={`span-4 stack-sm strategy-tile${yours ? ' is-yours' : ''}`}
      role="group"
      aria-label={`${label} plan`}
      aria-current={yours ? 'true' : undefined}
    >
      <span className="eyebrow">{label}</span>
      <span className="num mid-number">
        {plan.debtFreeDate ? monthYear(plan.debtFreeDate, settings.locale) : 'Never'}
      </span>
      <span className="small muted">
        {durationText(plan.months)}, <Money cents={plan.totalInterestCents} /> interest
      </span>
      {/* Its own line, so a long name never crowds it on a narrow card. */}
      {yours && <span className="small strategy-yours">Your order</span>}
    </div>
  )
}

/**
 * The plans at an extra the owner typed, or, with none, at the pace of their
 * money plan, each debt listed in the order the owner's own setting clears it.
 */
function PayoffPlan({ extraCents }: { extraCents: number | null }) {
  const { timeZone } = useApp().settings
  const today = isoDaysAgo(0, timeZone)
  const input = extraCents === null ? {} : { extraCents }
  const plans = useAction('plan_debt_payoff', input, { placeholderData: keepPreviousData })
  if (!plans.data) return <LoadingOrError error={plans.error} />
  const data = plans.data
  // An extra the owner typed is only a try, so nothing of their plan holds for it.
  const yourPlan = extraCents === null ? data.yourPlan : null
  if (data.debts.length === 0) {
    return <p className="empty">Add an interest rate for a debt above to see a plan.</p>
  }
  const strategy = data.chosen
  const plan = data[strategy]
  // Soonest paid off first; a debt that never clears goes last.
  const order = [...plan.debts].sort((a, b) => (a.months ?? Infinity) - (b.months ?? Infinity))
  return (
    <>
      <div className="grid">
        {STRATEGIES.map((s) => (
          <StrategyTile
            key={s.value}
            plans={data}
            strategy={s.value}
            yours={s.value === strategy}
          />
        ))}
      </div>
      <span className="small muted">
        Paying <Money cents={plan.monthlyPaymentCents} /> a month in all
        {yourPlan ? ', the pace your plan keeps. ' : '.'}
        {yourPlan && <CostsOnTheWay costs={yourPlan.costs} today={today} />}
      </span>
      <span className="small">{STRATEGIES.find((s) => s.value === strategy)!.about}</span>
      {order.map((debt, index) => (
        <div key={debt.id} className="list-row">
          <span className="num small muted" style={{ width: 20 }}>
            {index + 1}
          </span>
          <span className="grow">{debt.name}</span>
          <span className="small muted">{durationText(debt.months)}</span>
        </div>
      ))}
      {data.needsDetails.length > 0 && (
        <p className="notice">
          Left out until they have terms: {data.needsDetails.map((d) => d.name).join(', ')}.
        </p>
      )}
    </>
  )
}

/** The button that opens Add a loan. */
function AddLoanButton({ onOpen }: { onOpen: () => void }) {
  return (
    <button type="button" className="btn" onClick={onOpen}>
      Add a loan
    </button>
  )
}

/** The loans no plan above counts, since Leeway sees only their payment. */
function LoansNotCounted() {
  const plans = useAction('plan_debt_payoff', {})
  return plans.data ? <LeftOutCard loans={plans.data.leftOut} /> : null
}

export function DebtsSection() {
  const [adding, setAdding] = useState(false)
  const [extra, setExtra] = useState('')
  const extraField = useAmountField(extra, { min: 0 })
  // Left empty, the plans keep the money plan's pace; one that can't be read, or a
  // negative one, counts as no extra, and its note says so.
  const typed = extra.trim() === '' ? null : (parseMoney(extra) ?? 0)
  const extraCents = useDebounced(extraField.note !== null ? 0 : typed, 400)
  const accounts = useAction('list_accounts')
  if (!accounts.data) return <LoadingOrError error={accounts.error} />
  // The ones the payoff plan counts: shown, still shared by the bank, and owing.
  const debts = accounts.data.filter((a) => isOwed(a) && isCounted(a) && (a.balanceCents ?? 0) > 0)
  const form = adding && <AddLoanForm onClose={() => setAdding(false)} />
  const addButton = <AddLoanButton onOpen={() => setAdding(true)} />
  if (debts.length === 0) {
    return (
      <>
        {form}
        <LoansNotCounted />
        <NoDebts hasAccounts={accounts.data.length > 0} addButton={addButton} />
      </>
    )
  }
  return (
    <>
      {form}
      <LoansNotCounted />
      <Card static="list" label="Your debts" className="stack-sm">
        <div className="row-between wrap">
          <h2>Your debts</h2>
          {addButton}
        </div>
        {debts.some((account) => account.aprPercent === null) && (
          <p className="small muted">
            Your bank did not send every interest rate. Find it on the statement and add it here.
          </p>
        )}
        {debts.map((account) => (
          <DebtTerms key={account.id} account={account} />
        ))}
      </Card>
      <Card static="pending" label="Cards and loans, paid off" className="stack">
        <div className="row-between wrap">
          <h2>Cards and loans, paid off</h2>
          <Setting label="Extra each month">
            <input
              className="input num"
              style={{ width: 110 }}
              inputMode="decimal"
              aria-label="Extra each month"
              placeholder="Your plan"
              {...extraField.inputProps}
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            />
          </Setting>
        </div>
        {/* The plan then counts no extra, so say why rather than show it quietly. */}
        <AmountNote id={extraField.id} text={extraField.shown} />
        <PayoffPlan extraCents={extraCents} />
      </Card>
    </>
  )
}

/**
 * Nothing owed: said plainly, or, with no accounts yet, the way to bring them
 * in. Either way a loan no bank sends can be added.
 */
function NoDebts({ hasAccounts, addButton }: { hasAccounts: boolean; addButton: ReactNode }) {
  return (
    <Card static="empty" label="Debts" className="stack-sm">
      {hasAccounts ? (
        <p className="empty">No credit cards or loans with a balance, so nothing to pay off.</p>
      ) : (
        <p className="empty">
          No accounts yet. <Link to={settingsPath('banks')}>Connect a bank</Link> to see what your
          cards and loans cost.
        </p>
      )}
      <div className="row wrap">
        <span className="small muted">Owe someone your bank does not show?</span>
        {addButton}
      </div>
    </Card>
  )
}
