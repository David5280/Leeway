// What Spending leads with, answering "how much have I spent, and is it too
// much?". For the current period that is the one spending limit: what was
// spent of the paycheck plan (or of the budgets before a plan is kept), how
// much is left or how far past it is, and the category most of it went to.
// Leeway keeps no budget history, so a past period is measured against
// today's budgets, and the card says so. With no plan and no budget yet it
// says what was spent and, for the period still running, offers the next step.

import type { Budget } from '../../api/client'
import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { KeyFigure } from '../../components/design/KeyFigure'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { SumRow } from '../../components/design/SumRow'
import { EaseOff } from '../../components/EaseOff'
import { LimitBar } from '../../components/LimitBar'
import { LoadingOrError } from '../../components/ui'
import { useApp } from '../../lib/app'
import { limitDrill } from '../../lib/drills/limit'
import { budgetsDrill } from '../../lib/drills/spending'
import { easing } from '../../lib/easing'
import { dayLabel, periodLabel, periodWord } from '../../lib/format'
import {
  landsPast,
  LIMIT_WORDS,
  limitNote,
  limitPeriod,
  standingWords,
  type SpendingLimit,
} from '../../lib/spendingLimit'
import { hasBudgets, leadTitle, usedCaption } from './leadText'

interface LeadProps {
  budget: Budget
  /** Opens the budget suggestions, the next step while nothing is budgeted. */
  onSuggest: () => void
}

export function SpendingLead({ budget, onSuggest }: LeadProps) {
  const current = budget.period.offset === 0
  const limit = useAction('get_spending_limit', {}, { enabled: current })
  if (!current && hasBudgets(budget)) return <PastBudgets budget={budget} />
  if (current && limit.data === undefined) return <LoadingOrError error={limit.error} />
  if (current && limit.data) return <LimitLead limit={limit.data} />
  return <NoBudgets budget={budget} onSuggest={onSuggest} />
}

/** What was spent of the limit, how that stands, and where it went. */
function LimitLead({ limit }: { limit: SpendingLimit }) {
  const { money, settings } = useApp()
  const date = (iso: string) => dayLabel(iso, settings.locale)
  const title = `Spent this ${limitPeriod(limit.by, periodWord(settings.period.kind))}`
  const since = `Since ${date(limit.start)}`
  return (
    <Card drill={limitDrill(limit, since)} label={title} className="stack-sm">
      <SectionHead icon="moneyOut" title={title} />
      <KeyFigure
        label={since}
        cents={limit.spentCents}
        caption={
          <>
            Of {LIMIT_WORDS[limit.by].whose} <Money cents={limit.limitCents} />.{' '}
            <b className={limit.leftCents < 0 ? 'over' : undefined}>
              {standingWords(limit, money, date)}
            </b>
            .
          </>
        }
      />
      <LimitBar limit={limit} />
      <Advice limit={limit} />
    </Card>
  )
}

/** What to do about it: the one place to spend less where that helps, or the pace in words. */
function Advice({ limit }: { limit: SpendingLimit }) {
  const { money } = useApp()
  const { data: lately } = useAction('get_spending_lately')
  const past = limit.leftCents < 0 ? null : landsPast(limit, money)
  const ease = past && lately && easing(lately)
  const words = ease ? (
    <>
      {past} <EaseOff {...ease} />
    </>
  ) : (
    limitNote(limit, money)
  )
  return words && <span className="small">{words}</span>
}

/**
 * A finished period against today's budgets: budgeted, minus spent in them,
 * minus what went where no budget is set, is what was left (or "Over by").
 */
function PastBudgets({ budget }: { budget: Budget }) {
  const { money, settings } = useApp()
  const title = leadTitle(budget, periodWord(settings.period.kind), settings.locale)
  const { budgetedCents, budgetedSpentCents, unbudgetedSpentCents, leftCents } = budget.totals
  const over = leftCents < 0
  const label = periodLabel(budget.period.start, budget.period.end, settings.locale)
  return (
    <Card drill={budgetsDrill(budget, label, money)} label={title} className="stack-sm">
      <SectionHead icon="moneyOut" title={title} />
      <KeyFigure
        label="Spent in your budgets"
        cents={budgetedSpentCents}
        caption={usedCaption(budget.totals)}
      />
      <span className="playbook-rows">
        <span className="playbook-sum" role="group" aria-label="How your budgets add up">
          <SumRow
            name="Today's budgets"
            detail="Leeway keeps no budget history"
            cents={budgetedCents}
          />
          <SumRow name="Spent" cents={budgetedSpentCents} sum="minus" />
          {unbudgetedSpentCents !== 0 && (
            <SumRow name="Spent with no budget" cents={unbudgetedSpentCents} sum="minus" />
          )}
          {/* Gone past the budgets: the over status, said in words, never a bare minus. */}
          <SumRow
            name={over ? 'Over by' : 'Left'}
            cents={Math.abs(leftCents)}
            tone={over ? 'problem' : undefined}
            className="playbook-total"
          />
        </span>
      </span>
    </Card>
  )
}

/** Nothing budgeted: what went out, in words, and for now the way to set budgets. */
function NoBudgets({ budget, onSuggest }: LeadProps) {
  const { settings } = useApp()
  const word = periodWord(settings.period.kind)
  const title = leadTitle(budget, word, settings.locale)
  const current = budget.period.offset === 0
  const spent = (
    <b>
      <Money cents={budget.totals.spentCents} />
    </b>
  )
  return (
    <Card static="words" label={title} className="stack-sm">
      <SectionHead icon="moneyOut" title={title} />
      {current ? (
        <p>
          You&apos;ve spent {spent} this {word}, with no budgets to measure it against yet.
        </p>
      ) : (
        <p>You spent {spent}, with no budgets to measure it against.</p>
      )}
      {/* Budgets are set for now: a change made while looking back would change today's. */}
      {current && (
        <>
          <p className="small muted">
            Give a category a budget below, or start from what you usually spend.
          </p>
          <div className="row wrap">
            <button type="button" className="btn primary" onClick={onSuggest}>
              Suggest budgets
            </button>
          </div>
        </>
      )}
    </Card>
  )
}
