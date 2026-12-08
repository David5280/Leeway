// Step 3: how budgets reset, the time zone, and when to warn.

import { useState, type FormEvent } from 'react'
import { useAction } from '../../api/hooks'
import { useUpdateSettings } from '../../api/settings'
import { PeriodEditor, timeZones, type PeriodSetting } from '../../components/PeriodEditor'
import { PercentInput } from '../../components/PercentInput'
import { ErrorNote, Setting } from '../../components/ui'
import { useApp } from '../../lib/app'
import { withYourName } from '../../lib/yourNames'
import { Frame, Nav } from './Frame'

export function PeriodStep({ onNext }: { onNext: () => void }) {
  const { settings } = useApp()
  const zones = timeZones()
  const [period, setPeriod] = useState<PeriodSetting>(settings.period)
  const [timeZone, setTimeZone] = useState(
    settings.timeZone === 'UTC' ? zones.current : settings.timeZone,
  )
  const [warnAt, setWarnAt] = useState(settings.defaultWarnAtPercent)
  const [name, setName] = useState(settings.yourNames[0] ?? '')
  const update = useUpdateSettings()
  // A setup picked up after a bank sync may already know the pay schedule; then it is not asked.
  const pay = useAction('get_pay').data

  function submit(event: FormEvent) {
    event.preventDefault()
    const yourNames = withYourName(settings.yourNames, name)
    update.mutate(
      { period, timeZone, defaultWarnAtPercent: warnAt, yourNames },
      { onSuccess: onNext },
    )
  }

  return (
    <Frame step={3}>
      <form className="stack" onSubmit={submit}>
        <h1>How do you budget?</h1>
        <p className="muted">
          Budgets start fresh at the start of each period. Monthly suits most people; pick Every
          paycheck to plan from one payday to the next.
        </p>
        <PeriodEditor
          value={period}
          found={pay?.period ?? null}
          entered={Boolean(pay?.yours)}
          onChange={setPeriod}
        />
        <Setting label="Time zone" hint="So your days start and end at your midnight">
          <select
            className="input"
            aria-label="Time zone"
            value={timeZone}
            onChange={(e) => setTimeZone(e.target.value)}
          >
            {zones.all.map((zone) => (
              <option key={zone} value={zone}>
                {zone === zones.current ? `${zone} (from your browser)` : zone}
              </option>
            ))}
          </select>
        </Setting>
        <Setting label="Warn me at" hint="How much of a budget is used before Leeway warns you">
          <div className="row">
            <PercentInput
              label="Warn me at percent"
              value={warnAt}
              onChange={(percent) => percent !== null && setWarnAt(percent)}
            />
            %
          </div>
        </Setting>
        <Setting
          label="Your name"
          hint="As your bank writes it, so money you send yourself never counts as income"
        >
          <input
            className="input"
            autoComplete="name"
            maxLength={80}
            placeholder="Your full name"
            aria-label="Your full name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </Setting>
        <p className="small muted">You can change all of this later in Settings.</p>
        <ErrorNote error={update.error} />
        <Nav next="Continue" busy={update.isPending} />
      </form>
    </Frame>
  )
}
