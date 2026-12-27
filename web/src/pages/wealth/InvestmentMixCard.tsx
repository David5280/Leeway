// Wealth's "Investment mix": what everything invested is made of, by kind of
// asset (US and international stock funds, single stocks, bonds, cash), as
// one strip with the kinds named under it. A line on top says where most of
// it sits and the one thing worth knowing beyond that; a note under it says
// how funds were sorted. With no holdings from a bank it shows nothing.

import { useAction } from '../../api/hooks'
import { ShareRows, ShareStrip } from '../../components/charts/ShareStrip'
import { Card } from '../../components/design/Card'
import { Money } from '../../components/design/Money'
import { SectionHead } from '../../components/design/SectionHead'
import { mixLead, mixNote, mixParts } from './investmentMix'

export function InvestmentMixCard() {
  const totals = useAction('get_investments', {}).data?.totals
  if (!totals || totals.mix.length === 0) return null
  const parts = mixParts(totals.mix)
  const note = mixNote(totals.mix)
  return (
    <Card static="chart" label="Investment mix" className="stack-sm">
      <SectionHead icon="growth" title="Investment mix" />
      <p className="small muted">
        Of the <Money cents={totals.balanceCents} /> you have invested, {mixLead(totals.mix)}.
        {note && ` ${note}`}
      </p>
      <ShareStrip parts={parts} />
      <ShareRows parts={parts} />
      <p className="small muted">
        Funds are sorted by what their names say they track, and a company's own shares count as
        single stocks.
      </p>
    </Card>
  )
}
