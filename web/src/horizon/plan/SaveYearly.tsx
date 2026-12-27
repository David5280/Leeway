// The yearly costs the plan leaves out until they are saved for, what a month
// of saving for them all takes, and the payoff date it makes: later, and one
// that already holds them. One press starts it.

import { CARDS, lookAhead } from '../../../../server/src/domain/horizon/ahead'
import { useAddFunds } from '../../api/addFunds'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { suggestionInput } from '../../pages/plan/goals/yearly/fundText'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../picture/GoalsAhead'

interface Props {
  today: string
  /** What a month of them takes. */
  unsavedCents: number
  ahead: Pick<NonNullable<Horizon['ahead']>, 'facts' | 'choice'>
}

export function SaveYearly({ today, unsavedCents, ahead: { facts, choice } }: Props) {
  const { locale } = useApp().settings
  const doneDate = useDoneDate(today)
  const { data } = useAction('list_sinking_funds')
  const add = useAddFunds()
  // A tracked bill is in the plan already.
  const costs = data?.suggestions.filter((one) => one.billId === null) ?? []
  if (costs.length === 0) return null
  const names = new Intl.ListFormat(locale, { type: 'conjunction' })
  const roomCents = facts.monthlyCents - unsavedCents
  // Nothing to say with no debt, or with no room for them in the budgets.
  const done =
    roomCents > 0 && lookAhead({ ...facts, monthlyCents: roomCents }, choice).doneIn[CARDS]
  return (
    <div className="hz-asks hz-moved" role="group" aria-label="Yearly costs your plan leaves out">
      <p>
        Your plan leaves out {names.format(costs.map((one) => one.name))}. Saving{' '}
        <Money cents={unsavedCents} /> a month puts {costs.length > 1 ? 'them' : 'it'} in
        {done ? (
          <>
            , and your debt is paid off in <strong>{doneDate(done)}</strong>
          </>
        ) : null}
        .
      </p>
      <button
        type="button"
        className="hz-chip"
        disabled={add.isPending}
        onClick={() => add.mutate(costs.map(suggestionInput))}
      >
        {costs.length > 1 ? `Save for all ${costs.length}` : 'Save for it'}
      </button>
      <ErrorNote error={add.error} />
    </div>
  )
}
