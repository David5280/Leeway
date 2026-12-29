// The Spending tab's first page, This month (or This paycheck, by the budget
// period): am I on budget? What has gone out in your budgets this period
// against them, with what is left (the lead), where it went, then where the
// period lands at this pace (Landing.tsx), then every category with its
// budget, changed in place with a tap, and income and transfers. After them
// come bills and subscriptions (this period only: they are about what is due
// now), the latest few transactions, then spending over the last few
// periods, why it changed (WhyChanged.tsx), what the holidays cost
// (Holidays.tsx), the top merchants and what each tag came to, each drawn in
// place (TrendCards.tsx, TagsCard.tsx).
// The arrows by the title step back to earlier periods, and Activity's
// spending over time follows them. Each category opens its own page a tap
// deeper; every transaction is under Activity. Spending never shows a figure
// to spend: that is Home's.

import { useState } from 'react'
import { useAction } from '../api/hooks'
import { Shell } from '../components/Shell'
import { LoadingOrError } from '../components/ui'
import { Suggestions } from './budgets/Suggestions'
import { BillsCard } from './spending/BillsCard'
import { BudgetsByCategory } from './spending/BudgetsByCategory'
import { HolidaysCard } from './spending/Holidays'
import { LandingCard } from './spending/Landing'
import { LatestTransactions } from './spending/LatestTransactions'
import { useSpendingPeriod } from './spending/period'
import { useSpendingSections } from './spending/sections'
import { WhereItWent } from './spending/WhereItWent'
import { SpendingHeader } from './spending/SpendingHeader'
import { SpendingLead } from './spending/SpendingLead'
import { TagsCard } from './spending/TagsCard'
import { MerchantsCard, SpendingTrendCard } from './spending/TrendCards'
import { WhyChangedCard } from './spending/WhyChanged'

export function Spending() {
  const [period, setPeriod] = useSpendingPeriod()
  // Budget suggestions open beside the button that asked for them: right under
  // the lead (offered while nothing is budgeted), so they are in view on a
  // phone, or above Budgets by category. One state, so only one is ever open.
  const [suggesting, setSuggesting] = useState<'lead' | 'list' | null>(null)
  const sections = useSpendingSections()
  const budget = useAction('get_budget', { offset: period })
  const categories = useAction('list_categories')

  return (
    <Shell columns sections={sections}>
      <SpendingHeader period={period} budget={budget.data} onStep={setPeriod} />
      {!budget.data || !categories.data ? (
        <LoadingOrError error={budget.error ?? categories.error} />
      ) : (
        <>
          <SpendingLead budget={budget.data} onSuggest={() => setSuggesting('lead')} />
          {suggesting === 'lead' && period === 0 && (
            <Suggestions onClose={() => setSuggesting(null)} />
          )}
          <WhereItWent budget={budget.data} />
          <LandingCard budget={budget.data} offset={period} />
          <BudgetsByCategory
            budget={budget.data}
            categories={categories.data}
            suggesting={suggesting === 'list'}
            onSuggesting={(open) => setSuggesting(open ? 'list' : null)}
          />
          {period === 0 && <BillsCard />}
          <LatestTransactions period={period} budget={budget.data} />
          <SpendingTrendCard period={period} budget={budget.data} />
          {period === 0 && (
            <>
              <WhyChangedCard />
              <HolidaysCard />
            </>
          )}
          <MerchantsCard period={period} budget={budget.data} />
          <TagsCard budget={budget.data} />
        </>
      )}
    </Shell>
  )
}
