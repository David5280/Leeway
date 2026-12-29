// The next holidays, paid for a little at a time: the saving Plan suggests from
// what the last ones cost over usual, one press to start, in both looks. Each
// look passes its classes for a button and a quiet line.

import { useAction, useActionMutation } from '../api/hooks'
import { useApp } from '../lib/app'
import { periodWord } from '../lib/format'
import { suggestionInput } from '../pages/plan/goals/yearly/fundText'
import { Money } from './design/Money'
import { ErrorNote } from './ui'

/** What a little from each paycheck makes of the next holidays: the saving Plan suggests, one press to start. */
export function SaveForHolidays({ button, hint }: { button: string; hint: string }) {
  const { settings } = useApp()
  const { data } = useAction('list_sinking_funds')
  const add = useActionMutation('add_sinking_fund')
  if (add.isSuccess) return <p className={hint}>Started. It is with your yearly costs on Plan.</p>
  const saving = data?.suggestions.find((one) => one.basis === 'holidays')
  if (!saving) return null
  return (
    <>
      <p>
        Put away{' '}
        <strong>
          <Money cents={saving.perPeriodCents} /> a {periodWord(settings.period.kind)}
        </strong>{' '}
        all year and the next ones pay for themselves.
      </p>
      <button
        type="button"
        className={button}
        disabled={add.isPending}
        onClick={() => add.mutate(suggestionInput(saving))}
      >
        Save for them
      </button>
      <ErrorNote error={add.error} />
    </>
  )
}
