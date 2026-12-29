// What a purchase spread over monthly payments at 0% would do, in words: each
// payment, the month the debt is then gone, and any interest that adds. Both
// looks say it the same.

import type { PaidOverTime } from '../../../server/src/domain/horizon/payOverTime'
import { useDoneDate } from '../lib/useDoneDate'
import { Money } from './design/Money'

/** Under a dollar is the rounding of a month, not a cost. */
const ROUNDING_CENTS = 100

export function PayOverTimeWords({ paid, today }: { paid: PaidOverTime; today: string }) {
  return (
    <>
      At 0% for {paid.months} months it is{' '}
      <strong>
        <Money cents={paid.monthlyCents} /> a month
      </strong>
      <DebtWords paid={paid} today={today} />. It is only worth it at 0%, with every payment on
      time.
    </>
  )
}

/** What it does to the debt; nothing with none, or with no end in sight already. */
function DebtWords({ paid, today }: { paid: PaidOverTime; today: string }) {
  const doneDate = useDoneDate(today)
  const { debtGoneIn, addedInterestCents } = paid
  if (!debtGoneIn.without) return null
  if (debtGoneIn.with === null) return ', and your debt is then never paid off at this pace'
  const later = debtGoneIn.with !== debtGoneIn.without
  return (
    <>
      , and your debt is {later ? '' : 'still '}paid off in {doneDate(debtGoneIn.with)}
      {later && `, not ${doneDate(debtGoneIn.without)}`}
      {addedInterestCents >= ROUNDING_CENTS && (
        <>
          , with <Money cents={addedInterestCents} /> more interest
        </>
      )}
    </>
  )
}
