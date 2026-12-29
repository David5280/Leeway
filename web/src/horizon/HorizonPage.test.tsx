import { cleanup, fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { Horizon } from '../../../server/src/domain/horizon/read'
import {
  failing,
  fakeServer,
  renderSignedIn,
  sentence,
  settingsHandlers,
  settingsWith,
} from '../test/fake'
import { paths } from '../routes'
import {
  CARD_MOVE,
  exampleHorizon,
  FREE_MOVE,
  move,
  shortPaycheckHorizon,
  type HorizonChanges,
  usualLeaving,
} from '../test/horizon'
import { observerAt } from '../test/observer'
import { COMPUTER, windowOf } from '../test/frames'
import { settingsPath } from '../pages/settings/paths'
import { HorizonPage } from './HorizonPage'

async function openHorizon(changes: HorizonChanges = {}) {
  fakeServer({ get_horizon: () => exampleHorizon(changes), list_alerts: () => [] })
  renderSignedIn(<HorizonPage />)
  return await screen.findByRole('heading', { level: 1 })
}

/** Paychecks with more to spare, so the one before the free card's due date can clear it. */
function roomyPaychecks(): Horizon['paychecks'] {
  const { paychecks } = exampleHorizon()
  const stretches = paychecks!.stretches.map((one) => ({ ...one, everydayCents: 100_000 }))
  return { ...paychecks!, stretches }
}

const why = () => document.querySelector('.hz-why')!.textContent
const readout = () => screen.getByRole('region', { name: 'Where things stand' })
const slider = (name: string) => screen.getByRole('slider', { name })
/** A move of the range input to a value, as a keyboard makes it. */
const slide = (name: string, value: number) => fireEvent.change(slider(name), { target: { value } })

describe('the best move', () => {
  it('is said first, with why, the move after it and the money left for fun', async () => {
    expect(await openHorizon()).toHaveTextContent('Pay off Everyday card: $1,800.00')
    expect(why()).toBe(
      'It costs you no interest yet. Pay it by Apr 4 and it stays that way. After that it ' +
        'charges 26%. Then $200.00 to Old card. $520 is yours for fun, $52 a day.',
    )
  })

  it('says what a card payment is worth over a year', async () => {
    expect(await openHorizon({ now: { moves: [CARD_MOVE] } })).toHaveTextContent(
      'Pay Old card: $200.00',
    )
    expect(why()).toContain('It charges the most interest. That is worth about $56 a year.')
  })

  it('says when a later paycheck can finish a statement in time', async () => {
    const part = { ...FREE_MOVE, amountCents: 60_000, keepsFree: false, mustCents: 0 }
    await openHorizon({ now: { moves: [part] }, paychecks: roomyPaychecks() })
    expect(why()).toContain(
      'It covers part of the statement, and your Apr 3 paycheck can finish it. Paid by Apr 4, ' +
        'it costs no interest.',
    )
  })

  it('says which paycheck finds the rest of a minimum it only starts on', async () => {
    const start = { ...CARD_MOVE, amountCents: 6_000 }
    await openHorizon({ now: { moves: [FREE_MOVE, start] }, paychecks: roomyPaychecks() })
    expect(why()).toContain(
      'Then $60.00 to Old card. Old card’s minimum needs $90.00 more by Apr 2. ' +
        'Your Mar 20 paycheck covers it. $520 is yours for fun',
    )
    // Once more goes to the cards today, that minimum is met.
    fireEvent.keyDown(slider('To your debt today'), { key: 'PageUp' })
    expect(why()).not.toContain('minimum needs')
  })

  it('warns when that paycheck cannot', async () => {
    const start = { ...CARD_MOVE, amountCents: 6_000 }
    await openHorizon({ now: { moves: [FREE_MOVE, start] } })
    expect(why()).toContain('Your Mar 20 paycheck can’t cover all of that.')
  })

  it('says how much of it is money that had no job', async () => {
    await openHorizon({ now: { moves: [{ ...CARD_MOVE, extraCents: 12_000 }] } })
    expect(why()).toContain('$120 of it had no job until now.')
  })

  it.each([
    [
      move({ kind: 'cover_overdraft', amountCents: 4_500 }),
      'Bring checking back above zero: $45.00',
    ],
    [move({ kind: 'pay_bill', name: 'Water', amountCents: 6_000 }), 'Pay Water now: $60.00'],
    [
      move({ kind: 'save', name: 'Lake trip', amountCents: 30_000 }),
      'Put away for Lake trip: $300.00',
    ],
  ])('covers every kind of move', async (best, words) => {
    const heading = await openHorizon({ now: { moves: [best, FREE_MOVE, CARD_MOVE] } })
    expect(heading).toHaveTextContent(words)
    expect(why()).toContain('Then $1,800.00 to Everyday card, and 1 more after it.')
  })

  it('is firm when the money does not reach payday', async () => {
    expect(await openHorizon({ now: { shortCents: 12_300 } })).toHaveTextContent(
      'You’re $123 short before Mar 20',
    )
    expect(why()).toContain('Then $1,800.00 to Everyday card')
  })

  it('names no next move when short with none', async () => {
    await openHorizon({ now: { shortCents: 12_300, moves: [] } })
    expect(why()).toMatch(/ask to move a bill if you can\.$/)
  })

  it('says so when nothing needs sending', async () => {
    expect(await openHorizon({ now: { moves: [], unplannedCents: 8_000 } })).toHaveTextContent(
      'Every bill and payment is covered. $600 is yours',
    )
    // Rent comes out of that paycheck, which cannot cover all of it.
    expect(why()).toBe(
      'Nothing needs sending until Mar 20. Your Mar 20 paycheck runs about $300 short of its own bills and spending, so keep that much unspent until then.',
    )
  })

  it('looks to what the next paycheck can send once nothing needs sending', async () => {
    const { paychecks } = exampleHorizon({ now: { moves: [] } })
    const stretches = paychecks!.stretches.map((stretch) => ({ ...stretch, due: [] }))
    await openHorizon({ now: { moves: [] }, paychecks: { ...paychecks!, stretches } })
    expect(why()).toBe(
      'Nothing needs sending until Mar 20. Your Mar 20 paycheck can send about $1,400 to Everyday card, which saves $364 a year. Every $100 you don’t spend before then can go there too, and saves $26 a year.',
    )
  })

  it('claims no money is theirs when none is', async () => {
    const heading = await openHorizon({ now: { moves: [], funLeftCents: 0 } })
    expect(heading).toHaveTextContent(/^Every bill and payment is covered$/)
  })
})

describe('a splurge', () => {
  const buy = (price: string) =>
    fireEvent.change(screen.getByRole('textbox', { name: 'Want to buy something?' }), {
      target: { value: price },
    })

  it('is waved through when fun money covers it', async () => {
    await openHorizon()
    buy('200')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Go for it. Your spare money covers it and nothing else moves. $320 is left for fun until Mar 20.',
    )
  })

  it('shows its true price once it takes from the cards, and can be taken back', async () => {
    const user = userEvent.setup()
    const heading = await openHorizon()
    buy('900')
    expect(screen.getByRole('status')).toHaveTextContent(
      'Fun money covers $520 of it. The other $380 comes from your debt payment. Your call.',
    )
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Your way: $1,620.00 to your debt',
    )
    expect(why()).toMatch(/That adds \$\d+ of interest, with your debt paid off in \w+ \d{4}\./)
    await user.click(screen.getByRole('button', { name: 'Back to the plan' }))
    expect(screen.getByRole('textbox')).toHaveValue('')
    expect(heading.textContent).toBeDefined()
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Pay off Everyday card')
  })

  it('shows the same purchase on a payment plan, for the length pressed', async () => {
    const user = userEvent.setup()
    await openHorizon()
    buy('900')
    const lengths = screen.getByRole('group', { name: 'Or pay over time' })
    expect(within(lengths).getByRole('button', { name: '12 months' })).toBePressed()
    expect(screen.getByText(/^At 0% for 12 months/)).toHaveTextContent('it is $75 a month')
    await user.click(within(lengths).getByRole('button', { name: '6 months' }))
    expect(screen.getByText(/^At 0% for 6 months/)).toHaveTextContent('it is $150 a month')
  })

  it('offers no payment plan for what fun money covers, or for a small price', async () => {
    await openHorizon({ now: { funLeftCents: 0 } })
    buy('99')
    expect(screen.queryByRole('group', { name: 'Or pay over time' })).toBeNull()
    buy('100')
    expect(screen.getByRole('group', { name: 'Or pay over time' })).toBeVisible()
  })

  it('takes savings first, and says what that delays', async () => {
    await openHorizon({
      now: { moves: [FREE_MOVE, move({ kind: 'save', name: 'Lake trip', amountCents: 40_000 })] },
    })
    buy('800')
    expect(screen.getByRole('status')).toHaveTextContent(
      /The other \$280 comes from your savings\. It costs no extra interest\./,
    )
  })

  it('names both when it takes from both', async () => {
    await openHorizon({
      now: { moves: [FREE_MOVE, move({ kind: 'save', name: 'Lake trip', amountCents: 40_000 })] },
    })
    buy('1200')
    expect(screen.getByRole('status')).toHaveTextContent('comes from your savings and debt payment')
  })

  it('is firm only when the money is not there', async () => {
    await openHorizon()
    buy('5000')
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Not before Mar 20\. It is \$[\d,]+ more than you have once bills/,
    )
    buy('nonsense')
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})

describe('moving along the picture', () => {
  it('starts from today, and warns of a paycheck ahead that falls short', async () => {
    await openHorizon()
    expect(readout()).toHaveTextContent('Today, Tue, Mar 10')
    expect(readout()).toHaveTextContent('In checking$3,400Owed$8,000For fun$520')
    expect(readout()).toHaveTextContent('The Mar 20 paycheck runs $150 short.')
  })

  it('says how things stand on any day', async () => {
    await openHorizon()
    slide('Day to look at', 6)
    expect(readout()).toHaveTextContent('Mon, Mar 16')
    expect(readout()).toHaveTextContent('Internet takes $80.00 that day.')
    slide('Day to look at', 12)
    expect(readout()).toHaveTextContent('This paycheck runs $150 short of what it has to cover.')
    slide('Day to look at', 28)
    expect(readout()).toHaveTextContent('Nothing is due that day.')
  })

  it('points out the tightest paycheck when none falls short', async () => {
    // As wide as the drawing is on a computer.
    vi.stubGlobal('ResizeObserver', observerAt(620))
    windowOf(COMPUTER)
    await openHorizon({ paychecks: roomyPaychecks() })
    expect(readout()).toHaveTextContent('Move along the picture to see any day or year.')
    slide('Day to look at', 12)
    expect(readout()).toHaveTextContent('Your tightest paycheck.')
    expect(screen.getByText(sentence(/spare, tightest$/))).toBeInTheDocument()
  })

  it('says a statement can wait when a later paycheck covers it in time', async () => {
    await openHorizon({ now: { moves: [CARD_MOVE] }, paychecks: roomyPaychecks() })
    expect(readout()).toHaveTextContent(
      'Everyday card can wait for your Apr 3 paycheck. Paid by Apr 4, it costs no interest.',
    )
  })

  it.each([
    [0, 'Your Mar 20 paycheck keeps $400 for it.'],
    [40_000, 'This one keeps $400 for it.'],
  ])('says which paycheck helps one that falls short', async (heldCents, helper) => {
    await openHorizon(shortPaycheckHorizon(heldCents))
    expect(readout()).toHaveTextContent(
      `More is due from your Apr 3 paycheck than it covers. ${helper}`,
    )
  })

  it('goes on through the goals and the years', async () => {
    await openHorizon()
    slide('Month to look at', 1)
    expect(readout()).toHaveTextContent('Apr 2026')
    expect(readout()).toHaveTextContent('Working on: Debt paid off.')
    slide('Month to look at', 120)
    expect(readout()).toHaveTextContent('Everything on your list is done.')
    slide('Year to look at', 100)
    expect(readout()).toHaveTextContent('2055, age 65')
    expect(readout()).toHaveTextContent('Low')
  })

  it('follows a pointer over each part', async () => {
    await openHorizon()
    for (const name of ['Day to look at', 'Month to look at', 'Year to look at']) {
      fireEvent.pointerMove(screen.getByRole('group', { name }), { clientX: 300 })
      expect(readout()).not.toHaveTextContent('Today')
      expect(document.querySelectorAll('.hz-cursor')).toHaveLength(1)
    }
  })
})

describe('the handle on today’s money', () => {
  const handle = () => slider('To your debt today')

  it('moves money between the cards and fun, by keyboard', async () => {
    await openHorizon()
    fireEvent.keyDown(handle(), { key: 'PageDown' })
    expect(handle()).toHaveAttribute('aria-valuetext', '$1,900')
    expect(readout()).toHaveTextContent('For fun$620')
    fireEvent.keyDown(handle(), { key: 'x' })
    expect(handle()).toHaveAttribute('aria-valuetext', '$1,900')
  })

  it('is dragged, and lands back on the plan when close to it', async () => {
    await openHorizon()
    fireEvent.pointerMove(handle(), { clientY: 0 })
    expect(handle()).toHaveAttribute('aria-valuetext', '$2,000')
    fireEvent.pointerDown(handle(), { clientY: 100, pointerId: 1 })
    fireEvent.pointerMove(handle(), { clientY: 140 })
    expect(screen.getByRole('button', { name: 'Back to the plan' })).toBeInTheDocument()
    fireEvent.pointerMove(handle(), { clientY: 103 })
    expect(screen.queryByRole('button', { name: 'Back to the plan' })).not.toBeInTheDocument()
    fireEvent.pointerUp(handle())
  })

  it('is not there with no cards to pay', async () => {
    await openHorizon({ now: { moves: [], funLeftCents: 0 } })
    expect(screen.queryByRole('slider', { name: 'To your debt today' })).not.toBeInTheDocument()
    expect(screen.getByText('Move along it to see any day')).toBeInTheDocument()
  })
})

describe('the owner’s list', () => {
  const list = () => screen.getByRole('region', { name: 'Your list, in your order' })
  const names = () =>
    within(list())
      .getAllByRole('listitem')
      .map((item) => item.querySelector('.hz-goal-name')!.firstChild!.textContent)

  it('is reordered with its buttons, and says what that costs', async () => {
    const user = userEvent.setup()
    await openHorizon()
    expect(list()).toHaveTextContent(/This way costs \$[\d,]+ of interest from here\./)
    await user.click(screen.getByRole('button', { name: 'Move Lake trip up' }))
    expect(names()).toEqual(['Lake trip', 'Debt paid off', 'Emergency fund', 'New roof'])
    expect(list()).toHaveTextContent(/Your way: That adds \$[\d,]+ of interest/)
    await user.click(screen.getByRole('button', { name: 'Move Lake trip down' }))
    expect(names()[0]).toBe('Debt paid off')
  })

  it('is reordered by dragging or by arrow keys on the picture', async () => {
    await openHorizon()
    const roof = () => screen.getByRole('button', { name: /^New roof, / })
    fireEvent.keyDown(roof(), { key: 'ArrowLeft' })
    expect(names().indexOf('New roof')).toBe(2)
    fireEvent.keyDown(roof(), { key: 'Enter' })
    expect(names().indexOf('New roof')).toBe(2)
    fireEvent.pointerMove(roof(), { clientX: 0 })
    expect(names().indexOf('New roof')).toBe(2)
    fireEvent.pointerDown(roof(), { clientX: 350, pointerId: 1 })
    fireEvent.pointerMove(roof(), { clientX: 349 })
    fireEvent.pointerMove(roof(), { clientX: -400 })
    fireEvent.pointerUp(roof())
    expect(names()[0]).toBe('New roof')
  })

  it('says when a goal is never met at this pace', async () => {
    const { facts, ...rest } = exampleHorizon().ahead!
    const roof = { ...facts.goals[2]!, remainingCents: 100_000_000 }
    await openHorizon({
      ahead: { ...rest, facts: { ...facts, goals: [roof], monthlyCents: 20_000 } },
    })
    expect(list()).toHaveTextContent('Not at this pace')
    expect(screen.getByText('Your list runs past 65 at this pace.')).toBeInTheDocument()
  })
})

describe('the next dollar', () => {
  const uses = (horizon: Horizon) => horizon.nextDollar.uses
  const [free, debt, invest, savings] = uses(exampleHorizon())

  it('compares every place it could go on one scale', async () => {
    await openHorizon()
    const items = within(
      screen.getByRole('region', { name: 'What your next $100 does in a year' }),
    ).getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'Keep Everyday card free of interest$26.00',
      'Pay down Old card$28.00',
      'Invest it$6.00',
      expect.stringMatching(/^Keep it in savings\$/),
    ])
    expect(items[1]!.querySelector('.hz-bar')).toHaveStyle({ width: '100%' })
    expect(screen.getByText(/keeping it clear comes first/)).toBeInTheDocument()
  })

  it.each([
    [{ uses: [debt!, invest!], close: false }, /is a sure gain/],
    [{ uses: [invest!, savings!], close: false }, /some years lose money/],
    [{ uses: [free!, debt!], close: true }, /are close/],
  ])('says what matters about how they compare', async (nextDollar, note) => {
    await openHorizon({ nextDollar })
    expect(screen.getByText(note)).toBeInTheDocument()
    // With a debt among them, a lower rate is worth a look too.
    const lower = screen.queryByRole('link', { name: 'See what a lower rate would save' })
    if (nextDollar.uses.includes(debt!)) expect(lower).toHaveAttribute('href', paths.cardPayoff())
    else expect(lower).toBeNull()
  })
})

describe('what the owner’s job adds', () => {
  const asked = () => screen.queryByRole('group', { name: 'What your job adds' })
  async function openKnowing(employerAddsPercent: number | null) {
    const settings = settingsWith({ employerAddsPercent })
    const server = fakeServer({
      get_horizon: () => exampleHorizon(),
      list_alerts: () => [],
      ...settingsHandlers(settings),
    })
    renderSignedIn(<HorizonPage />, { settings })
    await screen.findByRole('heading', { level: 1 })
    return server
  }

  it('is asked until they say, and one press answers it', async () => {
    const server = await openKnowing(null)
    await userEvent.click(within(asked()!).getByRole('button', { name: '$0.50' }))
    expect(server.actions('update_settings')).toEqual([{ employerAddsPercent: 50 }])
    expect(
      await screen.findByText(sentence('Your job adds $0.50 for each $1. Change')),
    ).toBeVisible()
    expect(asked()).toBeNull()
  })

  it('stays out of the way once answered, and can be changed', async () => {
    await openKnowing(0)
    expect(screen.getByText(/Your job adds nothing more\./)).toBeVisible()
    await userEvent.click(screen.getByRole('button', { name: 'Change' }))
    expect(asked()).toBeVisible()
  })

  it('leads the comparison while there is any left to get', async () => {
    const match = { kind: 'match', accountId: null, name: null, percent: 50, range: null } as const
    const { uses } = exampleHorizon().nextDollar
    await openHorizon({ nextDollar: { uses: [match, ...uses], close: false } })
    expect(screen.getByText('Get what your job adds')).toBeVisible()
    expect(screen.getByText(/Ask your employer to put in more/)).toBeVisible()
  })
})

describe('with less to go on', () => {
  it('asks for a checking account rather than guess', async () => {
    const heading = await openHorizon({ now: { cashKnown: false, cashCents: 0 } })
    expect(heading).toHaveTextContent('Leeway can’t see your checking yet')
    expect(screen.getByRole('link', { name: 'Connect it' })).toHaveAttribute(
      'href',
      settingsPath('banks'),
    )
    expect(screen.queryByRole('slider')).not.toBeInTheDocument()
  })

  it('still answers with no pay schedule or plan', async () => {
    await openHorizon({ paychecks: null, ahead: null, later: null })
    expect(screen.getByRole('heading', { name: 'Today' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Then your goals' })).not.toBeInTheDocument()
    fireEvent.keyDown(slider('To your debt today'), { key: 'PageDown' })
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Your way')
  })

  it('leaves out the years without a birth year, and the goals with none left', async () => {
    const example = exampleHorizon()
    const facts = { ...example.ahead!.facts, debts: [], goals: [] }
    await openHorizon({
      now: { moves: [] },
      later: null,
      ahead: { ...example.ahead!, facts, choice: { ...example.ahead!.choice, order: ['cards'] } },
    })
    expect(screen.queryByRole('heading', { name: 'Then your goals' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: /^Then until/ })).not.toBeInTheDocument()
    expect(screen.getByText('Done')).toBeInTheDocument()
  })

  it('shows where the usual pace ends up beside the plan by retirement', async () => {
    const { ahead } = exampleHorizon()
    await openHorizon({ ahead: { ...ahead!, usual: usualLeaving(50_000) } })
    const part = document.querySelector('.hz-part-later')!
    expect(part).toHaveTextContent(
      /The way you usually spend, the dashed line, it’s \$[\d.]+K to \$[\d.]+K\./,
    )
    expect(part.querySelectorAll('.hz-usual-line')).toHaveLength(1)
    cleanup()
    await openHorizon()
    expect(document.querySelector('.hz-part-later .hz-usual-line')).toBeNull()
  })

  it('says when work could be a choice, under the years it rests on', async () => {
    const { later } = exampleHorizon()
    const ages = { low: 77, mid: 68, high: 63 }
    const couldStop = { needMonthlyCents: 420_000, uncounted: null, ages }
    await openHorizon({ later: { ...later!, couldStop } })
    expect(
      screen.getByText(/Work could be a choice at about/).closest('.hz-part-later'),
    ).toHaveTextContent('Work could be a choice at about 68, not counting Social Security.')
    expect(screen.getByRole('link', { name: 'See what moves it' })).toHaveAttribute(
      'href',
      '/wealth/retirement',
    )
  })

  it('says so when it could not be worked out', async () => {
    fakeServer(
      { list_alerts: () => [] },
      { '/api/actions/get_horizon': failing('Try again soon.') },
    )
    renderSignedIn(<HorizonPage />)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Leeway couldn’t work this out just now. Try again soon.',
    )
  })
})

describe('on a wide screen', () => {
  it('keeps the tabs in a row across the top, on Home', async () => {
    windowOf(COMPUTER)
    fakeServer({ get_horizon: () => exampleHorizon(), list_alerts: () => [] })
    renderSignedIn(<HorizonPage />, { route: '/horizon' })
    await screen.findByRole('heading', { level: 1 })
    const tabs = screen.getByRole('navigation', { name: 'Main' })
    expect(tabs).toHaveClass('row-tabs')
    expect(within(tabs).getByRole('link', { name: 'Home' })).toHaveAttribute('aria-current', 'page')
  })

  it('has room for the amounts in today’s stack', async () => {
    windowOf(COMPUTER)
    await openHorizon()
    expect(screen.getByText(sentence('Debt $2,000'))).toBeInTheDocument()
    expect(screen.getByText('Paid today')).toBeInTheDocument()
  })
})
