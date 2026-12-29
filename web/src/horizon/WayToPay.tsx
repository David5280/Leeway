// Under a splurge: which way of paying for it costs no interest, and what the
// others would add. Nothing while every way is free.

import { useAction } from '../api/hooks'
import { Money } from '../components/design/Money'
import { freeWays } from '../lib/payWith'

export function WayToPay({ cents }: { cents: number }) {
  const ways = useAction('get_pay_with').data
  const costly = ways?.charging.find((card) => card.perHundredCents !== null)
  const use = ways && freeWays(ways)
  if (!costly || !use) return null
  return (
    <>
      {' '}
      Pay with {use}: on {costly.name} it costs{' '}
      <Money cents={Math.round((cents * costly.perHundredCents!) / 10_000)} precision="cents" /> a
      month until it is paid off.
    </>
  )
}
