// The pictures under Ask Leeway's answers: each screen's drawing with how
// things stand, moved along where it is, and nothing drawn from nothing.

import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LINKABLE_SCREENS } from '../../../../server/src/lib/appPaths'
import { FORECAST } from '../../test/billsAhead'
import { failing, fakeServer, renderSignedIn, type Handlers } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { retirementOf } from '../../test/planning'
import { playbookOf, SPLIT } from '../../test/playbook'
import { exampleLately } from '../../test/spendingLately'
import { worthPoint } from '../../test/worth'
import { forecastOf } from '../../test/calendar'
import { AnswerPicture, hasPicture } from './AnswerPicture'

afterEach(() => vi.unstubAllGlobals())

const history = [
  worthPoint('2026-01-05', 900_000, 500_000),
  worthPoint('2026-03-01', 1_000_000, 300_000),
]

/** Reads with something to draw on every screen. */
const READS: Handlers = {
  get_spending_lately: () => exampleLately(),
  get_forecast: () => FORECAST,
  get_payday_playbook: () => playbookOf({ split: SPLIT }),
  get_horizon: () => exampleHorizon(),
  get_net_worth: () => ({
    ...history.at(-1)!,
    history,
    historyStart: '2026-01-05',
    estimatedBefore: null,
  }),
  project_retirement: () => retirementOf({}, { birthYear: 1986 }),
}

function draw(pathname: string, reads: Handlers = {}) {
  const server = fakeServer({ ...READS, ...reads })
  renderSignedIn(<AnswerPicture screen={pathname} />)
  return { server, user: userEvent.setup() }
}

const readout = () => screen.findByRole('region', { name: 'Where things stand' })
const move = (name: string, value: number) =>
  fireEvent.change(screen.getByRole('slider', { name }), { target: { value } })

describe('which screens have a picture', () => {
  it('is every screen an answer may link to that is about figures over time', () => {
    const drawn = Object.values(LINKABLE_SCREENS).filter(hasPicture)
    expect(drawn).toEqual([
      '/spending',
      '/spending/bills',
      '/plan',
      '/plan/cards',
      '/wealth',
      '/wealth/retirement',
    ])
  })
})

describe('a picture', () => {
  it.each([
    ['/spending', 'The day to look at', /^Today/],
    ['/spending/bills', 'The day to look at', /^Today/],
    ['/plan/cards', 'The month to look at', /^Today/],
    ['/wealth', 'Net worth, day by day', /^Today/],
  ])('of %s starts today and tells of where it is moved to', async (pathname, slider, today) => {
    draw(pathname)
    expect(within(await readout()).getByRole('heading')).toHaveTextContent(today)
    move(slider, 1)
    expect(within(await readout()).getByRole('heading')).not.toHaveTextContent(today)
  })

  it('of the paycheck tells of the job pressed, and of all of it again', async () => {
    const { user } = draw('/plan')
    expect(await readout()).toHaveTextContent('This paycheck')
    const job = screen.getAllByRole('button')[0]!
    await user.click(job)
    expect(await readout()).toHaveTextContent('Planned')
    await user.click(job)
    expect(await readout()).toHaveTextContent('This paycheck')
  })

  it('of retirement starts at the age that covers it, and tries another', async () => {
    draw('/wealth/retirement')
    expect(await readout()).toHaveTextContent(/^Stopping at \d+/)
    move('The age you stop working', 3)
    const age = screen.getByRole('slider').getAttribute('aria-valuetext')!.replace('Stop at ', '')
    expect(await readout()).toHaveTextContent(`Stopping at ${age}`)
  })
})

describe('with nothing to draw', () => {
  it.each([
    ['/spending', 'get_spending_lately', { ...exampleLately(), stretches: [] }],
    ['/spending/bills', 'get_forecast', forecastOf([], null, [])],
    ['/plan', 'get_payday_playbook', playbookOf({ split: null })],
    ['/plan/cards', 'get_horizon', { ...exampleHorizon(), ahead: null }],
    ['/wealth', 'get_net_worth', { ...history[0]!, history: [], estimatedBefore: null }],
    ['/wealth/retirement', 'project_retirement', retirementOf({}, { birthYear: null })],
  ])('%s leaves the answer to its words', async (pathname, action, empty) => {
    const { server } = draw(pathname, { [action]: () => empty })
    await waitFor(() => expect(server.actions(action)).toHaveLength(1))
    await waitFor(() => expect(document.querySelector('.hz-answer')).toBeEmptyDOMElement())
  })

  it('leaves it to its words when it can’t be read', async () => {
    const { server } = draw('/spending', { get_spending_lately: failing('Not now') })
    await waitFor(() => expect(server.actions('get_spending_lately')).not.toHaveLength(0))
    expect(document.querySelector('.hz-answer')).toBeEmptyDOMElement()
  })
})
