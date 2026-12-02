// How the paycheck plan pays cards beyond their minimums: one switch under
// "Every dollar's job", with one line saying what the chosen plan does.
// Picking another plans the pay period again (update_settings cardPlan).

import { useActionMutation } from '../../../api/hooks'
import { ErrorNote, Segmented } from '../../../components/ui'
import { useApp } from '../../../lib/app'
import { CARD_PLANS, cardPlanWords, type CardPlan } from './splitText'

export function CardPlanSwitch({ value }: { value: CardPlan }) {
  const { money } = useApp()
  const save = useActionMutation('update_settings')
  // Shows the pick at once, while the plan is worked out again and read back.
  const picked = save.isError ? undefined : save.variables?.savingsPlan?.cardPlan
  const shown = picked ?? value
  return (
    <div className="stack-sm">
      <Segmented
        label="How to pay your cards"
        value={shown}
        options={CARD_PLANS}
        onChange={(cardPlan) => save.mutate({ savingsPlan: { cardPlan } })}
      />
      <span className="small muted">{cardPlanWords(shown, money)}</span>
      <ErrorNote error={save.error} />
    </div>
  )
}
