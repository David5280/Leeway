// What changed in a category, in words, for both looks: "9 purchases a month,
// was 6. $24 each, was $21."

import type { SpendingDriver } from '../../../server/src/domain/spendingDrivers'
import { perMonth } from '../../../server/src/lib/periods'
import { Money } from './design/Money'

export const DriverWords = ({
  driver: { now, before },
  days,
}: {
  driver: SpendingDriver
  /** How long each of the two stretches compared is. */
  days: number
}) => (
  <>
    <Often now={perMonth(now.count, days)} before={perMonth(before.count, days)} />{' '}
    <Each now={now.eachCents} before={before.eachCents} />
  </>
)

const Often = ({ now, before }: { now: number; before: number }) => (
  <>
    {now} purchases a month{now === before ? ', as before' : `, was ${before}`}.
  </>
)

/** Compared as shown, in whole units, so two amounts that read the same never "changed". */
const Each = ({ now, before }: { now: number; before: number }) => (
  <>
    <Money cents={now} /> each
    {Math.round(now / 100) !== Math.round(before / 100) && (
      <>
        , was <Money cents={before} />
      </>
    )}
    .
  </>
)
