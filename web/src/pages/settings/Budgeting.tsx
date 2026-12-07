// The budget period and pending transactions. When warnings show and how
// pace is judged are part of the money plan (moneyPlan/MoneyPlan.tsx).

import { useAction } from '../../api/hooks'
import { PeriodEditor } from '../../components/PeriodEditor'
import { Setting, Switch } from '../../components/ui'
import { useApp } from '../../lib/app'
import { Section, useSave } from './Section'

export function BudgetingSection() {
  const { settings } = useApp()
  const save = useSave()
  // The schedule of the pay in use, so Every paycheck need not ask for it.
  const pay = useAction('get_pay').data
  return (
    <Section id="budgeting" title="Budget period">
      <PeriodEditor
        value={settings.period}
        found={pay?.period ?? null}
        entered={Boolean(pay?.yours)}
        onChange={(period) => save.settings({ period })}
      />
      <Setting label="Count pending transactions" hint="Money is spent even before it posts">
        <Switch
          label="Count pending transactions"
          checked={settings.includePending}
          onChange={(includePending) => save.settings({ includePending })}
        />
      </Setting>
    </Section>
  )
}
