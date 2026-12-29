// Wealth's "What it's made of": what you own by kind of account, then what
// you owe by kind, each as one strip of shares with the kinds named under
// it, below a line on where most of it sits and how the debts weigh against
// it. With no balance on either side yet it shows nothing.

import { useAction } from '../../api/hooks'
import { ShareRows, ShareStrip } from '../../components/charts/ShareStrip'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { LeavingNote } from '../../components/LeavingNote'
import { SectionHead } from '../../components/design/SectionHead'
import { makeupInsight, wealthMakeup, type MakeupPart } from './makeup'

export function MakeupCard() {
  const accounts = useAction('list_accounts')
  if (!accounts.data) return null
  const makeup = wealthMakeup(accounts.data)
  if (makeup.own.length === 0 && makeup.owe.length === 0) return null
  return (
    <Card static="chart" label="What it's made of" className="stack-sm">
      <SectionHead icon="wallet" title="What it's made of" />
      <p className="small muted">{makeupInsight(makeup)}</p>
      <MakeupSide title="What you own" cents={makeup.ownCents} parts={makeup.own} />
      <LeavingNote accounts={accounts.data} className="small muted" />
      <MakeupSide title="What you owe" cents={makeup.oweCents} parts={makeup.owe} />
    </Card>
  )
}

/** One side: its name and total, its strip, then its kinds. Nothing on a side with none. */
function MakeupSide({
  title,
  cents,
  parts,
}: {
  title: string
  cents: number
  parts: MakeupPart[]
}) {
  if (parts.length === 0) return null
  return (
    <div className="stack-sm makeup-side">
      <h3 className="row-between makeup-head">
        <span>{title}</span>
        <Money cents={cents} />
      </h3>
      <ShareStrip parts={parts} />
      <ShareRows parts={parts} />
    </div>
  )
}
