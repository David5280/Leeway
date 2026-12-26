// What the paychecks so far say about the plan itself: whether it is one the
// owner keeps, and what to do when it is not.

import { Link } from 'react-router-dom'
import type { LimitBy } from '../../../../server/src/domain/spendingLimit'
import { Money } from '../../components/design/Money'
import { useApp } from '../../lib/app'
import { periodWord } from '../../lib/format'
import { limitPeriod } from '../../lib/spendingLimit'
import { paths } from '../../routes'
import type { PlanRecord } from './view'

/** With fewer finished paychecks than this there is no habit to speak of. */
const ENOUGH_TO_SAY = 3

/** The plan or the budgets, as the sentences below name them, and how to give them more room. */
const HELD_TO: Record<LimitBy, { theirs: string; keep: string; more: string; to: string }> = {
  plan: {
    theirs: 'their plan',
    keep: 'A plan you can keep beats a tight one',
    more: 'give it more room',
    to: paths.plan(),
  },
  budget: {
    theirs: 'today’s budgets',
    keep: 'Budgets you can keep beat tight ones',
    more: 'give them more room',
    to: paths.spending(),
  },
}

export function PlanKept({ record, by }: { record: PlanRecord; by: LimitBy | null }) {
  const { settings } = useApp()
  const { held, past, pastByCents } = record
  if (!by) return 'Everyday spending, bills left out.'
  if (held < ENOUGH_TO_SAY) return 'The line across is what each was held to.'
  const { theirs, keep, more, to } = HELD_TO[by]
  const word = limitPeriod(by, periodWord(settings.period.kind))
  if (past === 0) {
    return `Outside the holidays, your last ${held} ${word}s all stayed inside ${theirs}.`
  }
  return (
    <>
      Outside the holidays, {past} of your last {held} {word}s went past {theirs}, usually by about{' '}
      <Money cents={pastByCents} />.
      {past * 2 > held && (
        <>
          {' '}
          {keep}: <Link to={to}>{more}</Link> or trim below.
        </>
      )}
    </>
  )
}
