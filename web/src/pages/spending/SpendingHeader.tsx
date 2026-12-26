// The title of a Spending section that shows a budget period (Overview,
// Budgets), the period on screen and the period arrows. Looking back happens
// on Spending only: Home is always now. Back steps to the period
// before; forward stops at the current one.

import type { Budget } from '../../api/client'
import { Icon } from '../../components/ui'
import { useApp } from '../../lib/app'
import { periodWord } from '../../lib/format'
import { periodLine } from './leadText'
import { OLDEST_PERIOD, periodDistance } from './period'

interface HeaderProps {
  /** The section's name, Spending itself on the overview. */
  title?: string
  period: number
  /** The period's budget, once loaded, for its dates and how far through it is. */
  budget: Budget | undefined
  onStep: (period: number) => void
}

/** Where a period stands in words, or how far back it is until it loads. */
export function usePeriodStanding(period: number, budget: Budget | undefined): string {
  const { settings } = useApp()
  const distance = periodDistance(period, periodWord(settings.period.kind))
  return budget ? periodLine(budget, distance, settings.locale) : distance
}

export function SpendingHeader({ title = 'Spending', period, budget, onStep }: HeaderProps) {
  const standing = usePeriodStanding(period, budget)
  return (
    <div className="row-between">
      <div>
        <h1>{title}</h1>
        <span className="muted">{standing}</span>
      </div>
      <PeriodArrows period={period} onStep={onStep} />
    </div>
  )
}

/** The arrows that step to the budget period before and the one after, up to the current one. */
export function PeriodArrows({ period, onStep }: Pick<HeaderProps, 'period' | 'onStep'>) {
  return (
    <div className="row" role="group" aria-label="Budget period">
      <button
        type="button"
        className="iconbtn"
        aria-label="Previous period"
        disabled={period <= OLDEST_PERIOD}
        onClick={() => onStep(period - 1)}
      >
        <Icon name="back" />
      </button>
      <button
        type="button"
        className="iconbtn"
        aria-label="Next period"
        disabled={period >= 0}
        onClick={() => onStep(period + 1)}
      >
        <Icon name="forward" />
      </button>
    </div>
  )
}
