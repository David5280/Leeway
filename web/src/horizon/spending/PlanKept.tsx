// What the paychecks so far say about the plan itself: whether it is one the
// owner keeps, and what to do when it is not.

import { Link } from 'react-router-dom'
import { Money } from '../../components/design/Money'
import { paths } from '../../routes'
import type { PlanRecord } from './view'

/** With fewer finished paychecks than this there is no habit to speak of. */
const ENOUGH_TO_SAY = 3

export function PlanKept({ record: { held, past, pastByCents } }: { record: PlanRecord }) {
  if (held < ENOUGH_TO_SAY) return 'The line across is what each was held to.'
  if (past === 0) {
    return `Outside the holidays, all of your last ${held} stayed inside their plan.`
  }
  return (
    <>
      Outside the holidays, {past} of your last {held} went past their plan, usually by about{' '}
      <Money cents={pastByCents} />.
      {past * 2 > held && (
        <>
          {' '}
          A plan you can keep beats a tight one: <Link to={paths.plan()}>give it more room</Link> or
          trim below.
        </>
      )}
    </>
  )
}
