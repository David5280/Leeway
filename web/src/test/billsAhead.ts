// Six weeks of made-up bills for tests of Bills in the new look: an overdue
// bill, rent, a bill on a card, a card's payment and a trip, around two
// paydays, sorted into weeks by the server's own code.

import type { Forecast, ForecastItem } from '../api/client'
import { forecastOf } from './calendar'

export const DUES: ForecastItem[] = [
  { type: 'payday', date: '2026-11-20', amountCents: 250_000 },
  { type: 'payday', date: '2026-12-04', amountCents: 250_000 },
  {
    type: 'bill',
    date: '2026-11-15',
    billId: 'phone',
    name: 'Phone',
    amountCents: 6_000,
    overdue: true,
  },
  { type: 'bill', date: '2026-11-25', billId: 'rent', name: 'Rent', amountCents: 150_000 },
  {
    type: 'bill',
    date: '2026-12-10',
    billId: null,
    accountId: 'card-a',
    name: 'Acme Card payment',
    amountCents: 4_000,
  },
  {
    type: 'event',
    id: 'lisbon',
    date: '2026-12-10',
    endsOn: '2026-12-14',
    title: 'Lisbon trip',
    kind: 'trip',
    suggestedCents: null,
    basedOn: 0,
    tripPage: true,
  },
]

export const ON_CARDS: Forecast['onCards'] = [
  {
    date: '2026-11-26',
    billId: 'streaming',
    name: 'Streaming',
    amountCents: 1_599,
    cardId: 'card-a',
    cardName: 'Acme Card',
  },
]

export const FORECAST = forecastOf(DUES, null, ON_CARDS)
