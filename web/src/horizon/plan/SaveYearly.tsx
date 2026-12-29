// The yearly costs nothing is saved for, which the plan pays from the month each
// comes in: what a month of saving for them all takes instead, and what that
// does to the payoff date. One press starts it.

import { CARDS, lookAhead } from '../../../../server/src/domain/horizon/ahead'
import { useAddFunds } from '../../api/addFunds'
import { useAction } from '../../api/hooks'
import { Money } from '../../components/design/Money'
import { ErrorNote } from '../../components/ui'
import { useApp } from '../../lib/app'
import { suggestionInput } from '../../pages/plan/goals/yearly/fundText'
import type { Horizon } from '../outcome'
import { useDoneDate } from '../../lib/useDoneDate'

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
  const planned = lookAhead(facts, choice).doneIn[CARDS]
  // Nothing to say with no debt, or with no room for them in the budgets.
  const done =
    roomCents > 0 &&
    lookAhead({ ...facts, monthlyCents: roomCents, costs: [] }, choice).doneIn[CARDS]
  return (
    <div className="hz-asks hz-moved" role="group" aria-label="Yearly costs with nothing saved">
      <p>
        Your plan pays for {names.format(costs.map((one) => one.name))} in the month{' '}
        {costs.length > 1 ? 'each' : 'it'} comes. Saving <Money cents={unsavedCents} /> a month
        spreads {costs.length > 1 ? 'them' : 'it'} out
        {done && done !== planned ? (
          <>
            , and your debt is paid off in <strong>{doneDate(done)}</strong> instead of{' '}
            {doneDate(planned ?? null)}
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
