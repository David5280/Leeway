// "Worth shopping around": insurance, internet and phone, each with what it
// costs, how that moved and every payment of about the past year
// (components/ShopRows). Not there while none of them is paid.

import { useId } from 'react'
import { useAction } from '../../api/hooks'
import { SHOP_HOW, ShopRows } from '../../components/ShopRows'

const CLASSES = { hint: 'hz-hint', dearer: 'hz-tone-owe', cheaper: 'hz-tone-save' }

export function ShopAround() {
  const costs = useAction('get_shop_around').data ?? []
  const title = useId()
  if (costs.length === 0) return null
  return (
    <section className="hz-wide" aria-labelledby={title}>
      <h2 id={title}>Worth shopping around</h2>
      <p className="hz-hint">{SHOP_HOW}</p>
      <ShopRows costs={costs} classes={CLASSES} />
    </section>
  )
}
