import { screen, within } from '@testing-library/react'
import { Route, Routes } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { TripDetail } from '../../api/client'
import { paths, SCREEN_ROUTES } from '../../routes'
import { tripDetail } from '../../test/calendar'
import { failing, fakeServer, renderSignedIn } from '../../test/fake'
import { TripPage } from './TripPage'

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-12T18:00:00Z'))
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

type Budget = NonNullable<TripDetail['budget']>

const SPENT = { travel: 70_000, stay: 90_000, food: 25_000, activities: 15_000 }

/** A budget with this much left in all; getting there has gone $100 over its part. */
const budget = (leftCents: number): Budget => ({
  goalId: 'goal',
  name: 'Lisbon trip',
  startsOn: '2026-12-10',
  endsOn: '2026-12-14',
  travelCents: 60_000,
  stayCents: 90_000,
  foodPerDayCents: 8_000,
  activitiesCents: 25_000,
  plannedCents: 200_000 + leftCents,
  leftCents,
  plannedByPart: { travel: 60_000, stay: 90_000, food: 40_000, activities: 25_000 },
  leftByPart: { travel: -10_000, stay: 0, food: 15_000, activities: 10_000 },
})

/** A trip of five days from Dec 10, $2,000 spent on it. */
async function openTrip(fields: Partial<TripDetail> = {}) {
  const trip = tripDetail({
    status: 'under_way',
    totalCents: 200_000,
    spentByPart: SPENT,
    ...fields,
  })
  fakeServer({ get_trip: () => trip, list_categories: () => [] })
  renderPage(trip)
  return screen.findByRole('heading', { level: 1 })
}

const renderPage = ({ startsOn, endsOn }: Pick<TripDetail, 'startsOn' | 'endsOn'>) =>
  renderSignedIn(
    <Routes>
      <Route path={SCREEN_ROUTES.trip} element={<TripPage />} />
    </Routes>,
    { route: paths.trip(startsOn, endsOn) },
  )

const why = () => document.querySelector('.hz-why')!

describe('a trip ahead', () => {
  const ahead = { status: 'upcoming', startsOn: '2026-12-30', endsOn: '2027-01-03' } as const

  it('says when it starts, what is paid and what is left of its budget', async () => {
    const heading = await openTrip({ ...ahead, budget: budget(15_000) })
    expect(heading).toHaveTextContent('Lisbon trip starts in 18 days')
    expect(why()).toHaveTextContent('$2,000 is paid already. $150 of the $2,150 planned is left.')
    expect(screen.getByRole('button', { name: 'Change the budget' })).toBeInTheDocument()
  })

  it('offers to plan one when there is none', async () => {
    await openTrip({ ...ahead, totalCents: 0 })
    expect(why()).toHaveTextContent('Nothing is paid yet. Plan a budget below')
    expect(screen.getByRole('region', { name: 'Plan a trip budget' })).toBeInTheDocument()
  })
})

describe('a trip under way', () => {
  it('says what is left as a day’s worth', async () => {
    const heading = await openTrip({ budget: budget(15_000) })
    expect(heading).toHaveTextContent('Lisbon trip has cost $2,000 so far')
    expect(why()).toHaveTextContent('Day 3 of 5. $150 of the $2,150 planned is left.')
    expect(why()).toHaveTextContent('That is about $50 a day until it ends.')
    expect(screen.queryByRole('button', { name: 'Change the budget' })).toBeNull()
  })

  it('says how far over it is, with no day’s worth to give', async () => {
    await openTrip({ budget: budget(-30_000) })
    expect(why()).toHaveTextContent('That is $300 more than you planned.')
    expect(why()).not.toHaveTextContent('a day')
  })
})

describe('a trip that is over', () => {
  it.each([
    [15_000, 'It came in $150 under what you planned.'],
    [0, 'Exactly what you planned.'],
    [-30_000, 'That is $300 more than you planned.'],
  ])('says what a day cost and how it came in', async (left, words) => {
    const heading = await openTrip({ status: 'past', budget: budget(left) })
    expect(heading).toHaveTextContent('Lisbon trip cost $2,000')
    expect(why()).toHaveTextContent('That is $400 a day for 5 days.')
    expect(why()).toHaveTextContent(words)
  })

  it('is plain about one day of travel no calendar named', async () => {
    const heading = await openTrip({ status: 'past', name: null, source: 'spending', days: 1 })
    expect(heading).toHaveTextContent('Travel cost $2,000')
    expect(why()).toBeEmptyDOMElement()
    expect(screen.queryByText(/booked in the two months before/)).toBeNull()
  })
})

describe('where it goes', () => {
  it('draws each part against what was planned, and marks one that went over', async () => {
    await openTrip({ budget: budget(15_000) })
    const parts = within(screen.getByRole('region', { name: 'Where it goes' }))
    const [travel, , food] = parts.getAllByRole('listitem')
    expect(travel).toHaveTextContent('Getting there$700of $600 planned')
    expect(travel!.querySelector('.hz-bar')).toHaveClass('hz-owe')
    expect(food).toHaveTextContent('Food$250of $400 planned')
    expect(food!.querySelector('.hz-bar')).toHaveClass('hz-fun')
    expect(parts.getByText(/The mark is what you planned/)).toHaveTextContent('$2,150 in all.')
  })

  it('has no marks without a budget', async () => {
    await openTrip()
    expect(document.querySelector('.hz-usual')).toBeNull()
    expect(screen.queryByText(/The mark is/)).toBeNull()
  })
})

it('says why a trip could not be read, with the way back', async () => {
  fakeServer({ get_trip: failing('Trip not found') })
  renderPage({ startsOn: '2026-01-01', endsOn: '2026-01-02' })
  expect(await screen.findByRole('alert')).toHaveTextContent(
    'Leeway couldn’t read this trip. Trip not found',
  )
  expect(screen.getByRole('link', { name: 'Plan', current: false })).toHaveAttribute(
    'href',
    paths.plan(),
  )
})
