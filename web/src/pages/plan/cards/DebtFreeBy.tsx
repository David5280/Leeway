// The debt free date on Paying off your debts: the month the owner wants
// every card paid off by. Picking a month previews it first (get_money_plan
// with that date, nothing saved): whether the plan gets there and how much
// fun money each paycheck gives up for it. Saving it makes each paycheck
// hold what the cards need before fun money, so the card amounts on Home and
// Payday change with it. Removing it puts fun money back.

import { useState } from 'react'
import { useAction } from '../../../api/hooks'
import { useUpdateSettings } from '../../../api/settings'
import { Card } from '../../../components/design/Card'
import { SectionHead } from '../../../components/design/SectionHead'
import { ErrorNote } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { todayIn } from '../../../lib/dates'
import { goalWords, monthChoices } from './debtFreeText'
import type { MoneyPlan } from './planText'

/** The month picked but not saved yet; '' for no date. */
const NONE = ''

export function DebtFreeBy({ plan }: { plan: MoneyPlan }) {
  const { settings, money } = useApp()
  const saved = settings.savingsPlan.debtFreeBy ?? NONE
  const [picked, setPicked] = useState(saved)
  const update = useUpdateSettings()
  const changed = picked !== saved
  const preview = useAction(
    'get_money_plan',
    { debtFreeBy: picked === NONE ? null : picked },
    { enabled: changed && picked !== NONE },
  )
  const shown = changed ? preview.data?.debtFreeGoal : plan.debtFreeGoal
  const save = () => update.mutate({ savingsPlan: { debtFreeBy: picked === NONE ? null : picked } })
  return (
    <Card static="form" label="Cards paid off by" className="stack-sm">
      <SectionHead icon="target" title="Cards paid off by" />
      <label className="stack-xs">
        <span className="small muted">
          Pick a month and each paycheck holds what your cards need for it before fun money.
        </span>
        <select
          className="input"
          value={picked}
          onChange={(event) => setPicked(event.target.value)}
        >
          <option value={NONE}>No date</option>
          {monthChoices(todayIn(settings.timeZone), settings.locale).map((month) => (
            <option key={month.value} value={month.value}>
              {month.label}
            </option>
          ))}
        </select>
      </label>
      {shown && <span className="small">{goalWords(shown, settings.locale, money)}</span>}
      <ErrorNote error={update.error ?? preview.error} />
      {changed && (
        <span className="row">
          <button type="button" className="btn primary" onClick={save} disabled={update.isPending}>
            {picked === NONE ? 'Remove the date' : 'Use this date'}
          </button>
        </span>
      )}
    </Card>
  )
}
