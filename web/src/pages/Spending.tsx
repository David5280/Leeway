// The Spending tab's overview: am I on budget? What has gone out in your
// budgets this period against them, with what is left (the lead), then the
// flexible spending pace, bills and subscriptions (this period only: they are
// about what is due now), the latest few transactions, then spending over the
// last few periods, the top merchants and what each tag came to, each drawn
// in place (TrendCards.tsx, TagsCard.tsx).
// The arrows by the title step back to earlier periods, and the sections that
// show a period (Budgets, Over time, Merchants) follow them. Every section is
// a sub-tab: each category's budget lives under Budgets, every transaction
// under Activity. Spending never shows a figure to spend: that is Home's.

import { useState } from 'react'
import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { PaceCard } from '../widgets/Pace'
import { Suggestions } from './budgets/Suggestions'
import { BillsCard } from './spending/BillsCard'
import { LatestTransactions } from './spending/LatestTransactions'
import { useSpendingPeriod } from './spending/period'
import { useSpendingSections } from './spending/sections'
import { WhereItWent } from './spending/WhereItWent'
import { SpendingHeader } from './spending/SpendingHeader'
import { SpendingLead } from './spending/SpendingLead'
import { TagsCard } from './spending/TagsCard'
import { MerchantsCard, SpendingTrendCard } from './spending/TrendCards'

export function Spending() {
  const [period, setPeriod] = useSpendingPeriod()
  // The lead offers budget suggestions while nothing is budgeted; they open under it.
  const [suggesting, setSuggesting] = useState(false)
  const sections = useSpendingSections()
  const budget = useAction('get_budget', { offset: period })

  return (
    <Shell columns sections={sections}>
      <SpendingHeader period={period} budget={budget.data} onStep={setPeriod} />
      {!budget.data ? (
        <LoadingOrError error={budget.error} />
      ) : (
        <>
          <SpendingLead budget={budget.data} onSuggest={() => setSuggesting(true)} />
          {period === 0 && suggesting && <Suggestions onClose={() => setSuggesting(false)} />}
          <WhereItWent budget={budget.data} />
          <PaceCard budget={budget.data} offset={period} />
          {period === 0 && <BillsCard />}
          <LatestTransactions budget={budget.data} />
          <SpendingTrendCard period={period} budget={budget.data} />
          <MerchantsCard period={period} budget={budget.data} />
          <TagsCard budget={budget.data} />
        </>
      )}
    </Shell>
  )
}
