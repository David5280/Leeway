// Under Home's lead figure, the rest of the picture at a glance: the cash in
// checking and the bills it has to cover before payday, the next paycheck,
// what is owed on cards and loans, and net worth. Each figure is the one its
// own page shows, read from the same query (Bills and ahead's cash flow, net
// worth), so the two can never disagree, and each opens that page. A figure
// whose read has not come back yet is left out rather than shown as $0.

import { Link } from 'react-router-dom'
import type { CashFlow, NetWorth } from '../api/client'
import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { dayLabel } from '../lib/format'
import { paths } from '../routes'

/** One figure of the picture: what it is, the amount, one line on it, and the page it opens. */
interface Fact {
  name: string
  cents: number
  line: string
  to: string
}

/** The cash and the next paycheck, from the cash flow; nothing for cash no checking balance shows. */
export function cashFacts(
  flow: CashFlow,
  /** To the cent: bills due are amounts owed. */
  exact: (cents: number) => string,
  date: (iso: string) => string,
): Fact[] {
  const facts: Fact[] = []
  if (flow.cashKnown) {
    const bills =
      flow.billsDueCents > 0
        ? `${exact(flow.billsDueCents)} of bills before payday`
        : 'No bills before payday'
    facts.push({ name: 'In checking', cents: flow.cashCents, line: bills, to: paths.bills() })
  }
  if (flow.expectedPayCents !== null) {
    // A payday read from too few paychecks is a guess, and the line says so.
    const when = `${flow.paydayEstimate ? 'Likely' : 'Due'} ${date(flow.nextPayday)}`
    facts.push({
      name: 'Next paycheck',
      cents: flow.expectedPayCents,
      line: when,
      to: paths.plan(),
    })
  }
  return facts
}

/** What is owed and net worth, from Wealth's net worth. */
export function worthFacts(worth: NetWorth): Fact[] {
  return [
    {
      name: 'Owed',
      cents: worth.liabilitiesCents,
      line: 'On cards and loans',
      to: paths.cardPayoff(),
    },
    {
      name: 'Net worth',
      cents: worth.netWorthCents,
      line: 'What you own, less what you owe',
      to: paths.wealth(),
    },
  ]
}

export function MoneyNow() {
  const { exact, settings } = useApp()
  // The same reads as Home's Plan and Wealth cards, so these share their answers.
  const flow = useAction('get_cash_flow')
  const worth = useAction('get_net_worth', { days: 365 })
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const facts = [
    ...(flow.data ? cashFacts(flow.data, exact, date) : []),
    ...(worth.data ? worthFacts(worth.data) : []),
  ]
  if (facts.length === 0) return null
  return (
    <ul className="money-now" aria-label="Your money now">
      {facts.map((fact) => (
        <li key={fact.name}>
          <Link to={fact.to} className="money-fact clickrow">
            <span className="eyebrow">{fact.name}</span>
            <b className="money-fact-figure">
              {/* Red only for a net worth below zero, a real problem. */}
              <Money cents={fact.cents} tone={fact.cents < 0 ? 'problem' : undefined} />
            </b>
            <span className="small muted">{fact.line}</span>
          </Link>
        </li>
      ))}
    </ul>
  )
}
