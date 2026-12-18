// The paycheck's move to savings, at the foot of Every dollar's job: how
// much to move this paycheck and where, or, when it is $0, why and when
// that changes, with how full the emergency fund is. The amount is the
// playbook's own (toSavings, the saving job's), and the date savings starts
// is the one debt-free date every screen gives (plan_debt_payoff). With no
// savings account to hold it, it asks for one rather than counting
// checking. Suggestions only: Leeway never moves money.

import { Link } from 'react-router-dom'
import { useAction } from '../../../api/hooks'
import { Money } from '../../../components/design/Money'
import { Icon } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import type { EmergencyView } from '../../../lib/emergencyText'
import { monthYear } from '../../../lib/format'
import { settingsPath } from '../../settings/paths'
import { fundPercent, heldWords, homeWords, savingsHome, type ToSavings } from './toSavingsText'

/**
 * Where to move it: the fund's accounts while there is something to move,
 * or, either way, a link to add a savings account when none holds it.
 */
function Home({ view, cents }: { view: EmergencyView | null; cents: number }) {
  const home = savingsHome(view)
  if (home.kind !== 'link') {
    return cents > 0 ? <span className="small muted">{homeWords(home)}</span> : null
  }
  return (
    <span className="small muted">
      <Link to={settingsPath('banks')}>Link a savings account</Link> to keep it apart from spending
      money.
    </span>
  )
}

/** How full the emergency fund is: what it holds of its target, with a bar; nothing without a target. */
function FundBar({ view }: { view: EmergencyView | null }) {
  if (!view || view.targetCents <= 0) return null
  return (
    <span className="split-savings-fund small">
      <span>
        Emergency fund: <Money cents={view.savedCents} /> of <Money cents={view.targetCents} />
      </span>
      <span className="split-track" aria-hidden="true">
        <span className="split-fill job-saving" style={{ width: `${fundPercent(view)}%` }} />
      </span>
    </span>
  )
}

/** How much to move to savings this paycheck, where, and when it is $0, why. */
export function ToSavingsRow({ toSavings }: { toSavings: ToSavings }) {
  const { money, settings } = useApp()
  const fund = useAction('get_emergency_fund')
  // Only a $0 line needs the date savings starts.
  const payoff = useAction('plan_debt_payoff', {}, { enabled: toSavings.heldBy === 'cards' })
  const view = fund.data ?? null
  const debtFreeDate = payoff.data?.yourPlan?.debtFreeDate
  const debtFree = debtFreeDate ? monthYear(debtFreeDate, settings.locale) : null
  const held = toSavings.heldBy !== null
  return (
    <span className="split-savings" role="group" aria-label="Move to savings">
      <span className="split-savings-head">
        <Icon name="piggy" />
        <span className="grow playbook-row-name">Move to savings</span>
        <b className="num">
          <Money cents={toSavings.cents} tone={toSavings.cents > 0 ? 'neutral' : 'muted'} />
        </b>
      </span>
      {held && <span className="small muted">{heldWords(toSavings, money, debtFree)}</span>}
      {toSavings.doneCents > 0 && (
        <span className="small">
          Moved <Money cents={Math.min(toSavings.doneCents, toSavings.cents)} /> so far.
        </span>
      )}
      {fund.isSuccess && <Home view={view} cents={toSavings.cents} />}
      <FundBar view={view} />
    </span>
  )
}
