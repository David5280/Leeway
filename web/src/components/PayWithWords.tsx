// What each way to pay costs, in words, for the debts page in both looks. Each
// look passes the class it colors a cost with.

import { Fragment } from 'react'
import { Link } from 'react-router-dom'
import { useApp } from '../lib/app'
import { billPath } from '../lib/calendar'
import { shortDate } from '../lib/format'
import { freeWays, type PayWith } from '../lib/payWith'
import { Money } from './design/Money'

/** What a free card asks for, wherever one is suggested. */
export const FREE_CARD_NOTE =
  'A free card stays free only while you pay the amount shown by its day, so put on it what you can cover.'

/** Why it matters which card is used, and what the usual month on the wrong one costs a year. */
export const WhyItMatters = ({ yearlyCents, tone }: { yearlyCents: number; tone: string }) => (
  <>
    A card that carries a balance charges interest on new purchases from the day you make them.
    {yearlyCents > 0 && (
      <>
        {' '}
        What you usually put there costs at least{' '}
        <strong className={tone}>
          <Money cents={yearlyCents} /> a year
        </strong>
        , even if you pay each month’s off by its end.
      </>
    )}
  </>
)

/**
 * The bills that go on a card that charges, each a tap from its page: the
 * easiest part to move, as one change to each lasts. Null with none, or with
 * no free way to pay them.
 */
export function BillsToSwitch({ ways }: { ways: PayWith }) {
  const bills = ways.charging.flatMap((card) => card.bills)
  if (bills.length === 0 || freeWays(ways) === null) return null
  const monthlyCents = bills.reduce((sum, bill) => sum + bill.monthlyCents, 0)
  return (
    <p>
      Start with the bills that go there:{' '}
      {bills.map(({ id, name }, index) => (
        <Fragment key={id}>
          {index > 0 && (index === bills.length - 1 ? ' and ' : ', ')}
          <Link to={billPath(id)}>{name}</Link>
        </Fragment>
      ))}
      , about <Money cents={monthlyCents} /> a month. Change how each is paid once, and it stops
      costing interest.
    </p>
  )
}

export const ChargesFromDayOne = ({
  card: { perHundredCents },
}: {
  card: PayWith['charging'][number]
}) =>
  perHundredCents === null ? (
    <>Charges from day one. Add its rate below to see what that costs.</>
  ) : (
    <>
      Charges from day one: <Money cents={perHundredCents} precision="cents" /> a month on each $100
    </>
  )

/** What keeps a card free: its open statement by a date, or each one as it comes. */
export function FreeWhile({ card: { statementCents, payBy } }: { card: PayWith['free'][number] }) {
  const { locale } = useApp().settings
  if (payBy === null) return 'Free while you pay each statement in full'
  return (
    <>
      Free if you pay <Money cents={statementCents} precision="cents" /> by{' '}
      {shortDate(payBy, locale)}
    </>
  )
}
