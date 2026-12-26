// Home's lead, "Your leeway": what you can spend today, what that is a day,
// and how many days it has to last until payday. The figure is the server's
// spendable, the lesser of the paycheck plan's spending money (or, before a
// plan is kept, the budget's room) and what is safe to spend from checking,
// and one line says which sets it. Tapping it opens that
// one's math (lib/drills/leeway.ts); the figure never waits on that math,
// only the sheet does. Beside it, two bars show the two limits it is the
// lesser of (LeewaySources.tsx), or once the budget is overspent, where the
// money went (LeewayOver.tsx); and under it the rest of the picture:
// checking, the next paycheck, what is owed and net worth (MoneyNow.tsx).
// Past the budget, the caption says what overspent it. When neither a budget
// nor a checking balance is known, it says so in words: nothing known is
// never $0.

import { Link } from 'react-router-dom'
import { useAction } from '../api/hooks'
import { Card } from '../components/design/Card'
import { HeroFigure } from '../components/design/HeroFigure'
import { Money } from '../components/design/Money'
import { useApp } from '../lib/app'
import { leewayDrillFor } from '../lib/drills/leeway'
import { dayLabel } from '../lib/format'
import { leewayLead, type LeewayLead } from '../lib/leewayLead'
import { settingsPath } from '../pages/settings/paths'
import { paths } from '../routes'
import { LeewayOver } from './LeewayOver'
import { LeewaySources } from './LeewaySources'
import { MoneyNow } from './MoneyNow'
import type { WidgetProps } from './types'

/** With neither a budget nor a checking balance, there is nothing to go on yet: say so. */
function NothingKnown() {
  return (
    <Card static="words" label="Your leeway" className="hero stack">
      <p className="eyebrow">Your leeway</p>
      <p className="hero-figure-caption">
        Not known yet. Give a few categories a budget, or link a checking account, and this shows
        what you can spend.
      </p>
      <span className="row wrap">
        <Link to={paths.spending()} className="btn primary tap">
          Set budgets
        </Link>
        <Link to={settingsPath('banks')} className="btn tap">
          Link a bank
        </Link>
      </span>
    </Card>
  )
}

/**
 * "About $29 a day, with 10 days until payday Fri.": the server's figure a
 * day, then how long until payday, kept apart so the two never read as one
 * sum. Without a payday the budget sets both, to the end of its period.
 */
function PerDay({ lead }: { lead: LeewayLead }) {
  const { settings } = useApp()
  const { days, payday } = lead
  const dayWord = days === 1 ? 'day' : 'days'
  return (
    <>
      About{' '}
      <b>
        <Money cents={lead.perDayCents} />
      </b>{' '}
      a day
      {payday
        ? `, with ${days} ${dayWord} until payday ${dayLabel(payday, settings.locale)}.`
        : ` for the next ${days} ${dayWord}.`}
    </>
  )
}

/**
 * Past the budget, what overspent it: everything spent but bills against
 * everything budgeted less what goals set aside, as the figure over it counts,
 * and the part spent where no budget is set, which a budget category's own bar
 * never shows.
 */
function OverCaption({ totals }: { totals: WidgetProps['budget']['totals'] }) {
  return (
    <>
      Spent <Money cents={totals.budgetedSpentCents + totals.unbudgetedSpentCents} /> of{' '}
      <Money cents={totals.budgetedCents - totals.setAsideCents} /> budgeted
      {totals.setAsideCents > 0 && ' after goals'}
      {totals.unbudgetedSpentCents > 0 && (
        <>
          , <Money cents={totals.unbudgetedSpentCents} /> of it where no budget is set
        </>
      )}
      .
    </>
  )
}

/** Past the paycheck plan: spent more than this paycheck's spending money, and how long until payday. */
function PlanOverCaption({ lead }: { lead: LeewayLead }) {
  const { settings } = useApp()
  const dayWord = lead.days === 1 ? 'day' : 'days'
  // A paycheck plan always runs to a payday.
  const payday = dayLabel(lead.payday!, settings.locale)
  return (
    <>
      Spent past this paycheck&apos;s spending money, with {lead.days} {dayWord} until payday{' '}
      {payday}.
    </>
  )
}

/** Under the figure: money a day while there is room, or what went past it. */
function Caption({ lead, totals }: { lead: LeewayLead; totals: WidgetProps['budget']['totals'] }) {
  if (lead.cents >= 0) return <PerDay lead={lead} />
  return lead.setBy === 'plan' ? <PlanOverCaption lead={lead} /> : <OverCaption totals={totals} />
}

/**
 * What sets the figure, in one line: the server's note when the cash sets it
 * or falls short (red only for a real problem), otherwise the budget, with
 * whether the cash was checked against it.
 */
function SetByLine({ lead }: { lead: LeewayLead }) {
  if (lead.note) {
    return <p className={`small ${lead.problem ? 'over' : 'muted'}`}>{lead.note}</p>
  }
  const by = lead.setBy === 'plan' ? 'your paycheck plan' : 'your budget'
  const words = lead.cashKnown ? `Set by ${by}; your cash covers it.` : `Set by ${by}.`
  return <p className="small muted">{words}</p>
}

/** Past the room, said for whichever room it is: the paycheck plan's or the budget's. */
const OVER_LABEL: Record<LeewayLead['setBy'], string> = {
  plan: 'Past your paycheck plan',
  budget: 'Over budget',
  cash: 'Over budget',
}

export function LeewayWidget({ budget }: WidgetProps) {
  const { money, settings } = useApp()
  const lead = leewayLead(budget)
  // Read only when the cash sets the figure, for the sheet alone; it shares
  // the cash card's read.
  const flow = useAction('get_cash_flow', {}, { enabled: lead?.setBy === 'cash' })
  if (!lead) return <NothingKnown />
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const drill = leewayDrillFor(lead.setBy, budget, flow, money, date)
  // Past the budget, the room is negative: shown as how far over, in red.
  const over = lead.cents < 0
  return (
    <Card drill={drill} label="Your leeway" className="hero leeway-hero" below={<MoneyNow />}>
      <div className="leeway-body">
        <div className="stack">
          <HeroFigure
            label={over ? OVER_LABEL[lead.setBy] : 'Your leeway today'}
            cents={Math.abs(lead.cents)}
            tone={over || lead.problem ? 'problem' : undefined}
            caption={<Caption lead={lead} totals={budget.totals} />}
          />
          <SetByLine lead={lead} />
        </div>
        {over ? <LeewayOver /> : <LeewaySources spendable={budget.spendable} />}
      </div>
    </Card>
  )
}
