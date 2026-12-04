// Things you own and owe, a section of Wealth: the home, car
// and loans the owner enters by hand, which count in net worth beside the
// bank's balances (plan/owned/OwnedCard.tsx).

import { Shell } from '../components/Shell'
import { OwnedCard } from './plan/owned/OwnedCard'
import { WEALTH_SECTIONS } from './wealth/sections'

export function OwnedPage() {
  return (
    <Shell sections={WEALTH_SECTIONS}>
      <h1>Things you own and owe</h1>
      <OwnedCard />
    </Shell>
  )
}
