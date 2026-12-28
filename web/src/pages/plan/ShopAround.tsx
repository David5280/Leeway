// Bills' "Worth shopping around": insurance, internet and phone, the bills
// another company may charge less for, each with what it costs, how that
// moved and every payment of about the past year (components/ShopRows). Not
// there while none of them is paid.

import { useAction } from '../../api/hooks'
import { Card } from '../../components/design/Card'
import { SectionHead } from '../../components/design/SectionHead'
import { SHOP_HOW, ShopRows } from '../../components/ShopRows'

const CLASSES = { hint: 'small muted', dearer: 'money-problem', cheaper: 'money-in' }

export function ShopAroundCard() {
  const costs = useAction('get_shop_around').data ?? []
  if (costs.length === 0) return null
  return (
    <Card static="list" label="Worth shopping around" className="stack-sm">
      <SectionHead icon="search" title="Worth shopping around" />
      <p className="small muted">{SHOP_HOW}</p>
      <ShopRows costs={costs} classes={CLASSES} />
    </Card>
  )
}
