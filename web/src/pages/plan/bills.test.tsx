import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Bill } from '../../api/client'
import { category, failing, type Handlers } from '../../test/fake'
import { bill, planServer, renderPlanning, series } from '../../test/planning'

afterEach(() => vi.unstubAllGlobals())

const phone = bill({ name: 'Phone', amountCents: 6000, anchorDate: '2026-11-20', autopay: true })
const netflix = bill({
  name: 'Netflix',
  kind: 'subscription',
  amountCents: 1549,
  anchorDate: '2026-12-05',
  matchPattern: 'netflix',
})
const streaming = category('Streaming')

/** The server for the bills section; list_bills reflects what create and delete did. */
function serve(start: Bill[] = [phone, netflix], extra: Handlers = {}, routes = {}) {
  let bills = [...start]
  return planServer(
    {
      list_bills: () => ({
        bills,
        monthlyCents: bills.reduce((sum, b) => sum + b.monthlyCents, 0),
        subscriptionsMonthlyCents: bills
          .filter((b) => b.kind === 'subscription')
          .reduce((sum, b) => sum + b.monthlyCents, 0),
        ended: [],
        cardPayments: [],
      }),
      list_categories: () => [streaming, category('Paycheck', { kind: 'income' })],
      find_recurring: () => [],
      create_bill: (input) => {
        const created = bill(input as Parameters<typeof bill>[0])
        bills = [...bills, created]
        return created
      },
      update_bill: (input) => ({ ...phone, ...input }),
      delete_bill: (input) => {
        bills = bills.filter((b) => b.id !== input.id)
        return { deleted: input.id, watching: false }
      },
      ...extra,
    },
    routes,
  )
}

const billsCard = () => screen.findByRole('region', { name: 'Bills' })

describe('a bill usually paid on another day', () => {
  const water = bill({ name: 'Water', amountCents: 5000, anchorDate: '2026-12-01' })
  const rent = bill({ name: 'Rent', amountCents: 90_000, anchorDate: '2026-12-01' })

  it('says so on its row, before the date or after it, and nothing on the others', async () => {
    const get_bill_days = () => [
      { billId: phone.id, daysOff: -5 },
      { billId: water.id, daysOff: 1 },
    ]
    serve([phone, water, rent], { get_bill_days })
    renderPlanning('/spending/bills')
    const row = async (name: RegExp) => within(await billsCard()).getByRole('button', { name })
    await waitFor(async () =>
      expect(await row(/^Phone/)).toHaveTextContent('Usually paid 5 days before this due date'),
    )
    expect(await row(/^Water/)).toHaveTextContent('Usually paid 1 day after this due date')
    expect(await row(/^Rent/)).not.toHaveTextContent('Usually paid')
  })
})

describe('a bill that ends', () => {
  const loan = bill({
    name: 'Car loan',
    amountCents: 42_500,
    anchorDate: '2026-12-14',
    lastDueOn: '2029-03-14',
  })

  it('says how many payments are left on its row', async () => {
    serve([loan, phone])
    renderPlanning('/spending/bills')
    const row = within(await billsCard()).getByRole('button', { name: /^Car loan/ })
    expect(row).toHaveTextContent('Monthly, 28 left')
    expect(within(await billsCard()).getByRole('button', { name: /^Phone/ })).not.toHaveTextContent(
      'left',
    )
  })

  it('says what a last day leaves to pay as it is picked, and keeps it', async () => {
    const server = serve()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /^Phone/ }))
    const form = await screen.findByRole('form', { name: 'Edit Phone' })
    const last = within(form).getByLabelText('Last payment')
    expect(last).toHaveAccessibleDescription(/For a loan or a plan that ends/)
    expect(within(form).queryByRole('status')).toBeNull()

    // A few days past the one due on the 20th.
    await user.type(last, '2027-02-25')
    expect(within(form).getByRole('status')).toHaveTextContent(
      '4 payments left, $240 in all. The last is due Feb 20, 2027.',
    )
    await user.clear(within(form).getByRole('textbox', { name: 'Amount' }))
    expect(within(form).getByRole('status')).toHaveTextContent('4 payments left. The last is due')
    await user.type(within(form).getByRole('textbox', { name: 'Amount' }), '60')
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(server.actions('update_bill')).toMatchObject([{ lastDueOn: '2027-02-25' }]),
    )
  })

  it('can be said to be a lease, which its name alone does not tell', async () => {
    const car = bill({ name: 'Acme Motor Finance', amountCents: 32_000, anchorDate: '2026-12-14' })
    const server = serve([car, phone])
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /^Acme/ }))
    const form = within(await screen.findByRole('form', { name: 'Edit Acme Motor Finance' }))
    const paysOff = form.getByRole('combobox', { name: 'Pays off' })
    expect(paysOff).toHaveDisplayValue('Not said')
    await user.selectOptions(paysOff, 'A lease')
    await user.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(server.actions('update_bill')).toMatchObject([{ financing: 'lease' }]),
    )
  })

  it('says what its name already tells, and asks nothing of an everyday bill', async () => {
    const server = serve([{ ...loan, financing: 'neither' }, phone])
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /^Car loan/ }))
    const form = within(await screen.findByRole('form', { name: 'Edit Car loan' }))
    const paysOff = form.getByRole('combobox', { name: 'Pays off' })
    expect(paysOff).toHaveDisplayValue('Neither')
    // Back to what the name says.
    await user.selectOptions(paysOff, 'A loan, by its name')
    await user.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.actions('update_bill')).toMatchObject([{ financing: null }]))
    await user.click(within(await billsCard()).getByRole('button', { name: /^Phone/ }))
    const everyday = within(await screen.findByRole('form', { name: 'Edit Phone' }))
    expect(everyday.queryByRole('combobox', { name: 'Pays off' })).toBeNull()
  })

  it('goes on again once its last day is cleared', async () => {
    const server = serve([loan])
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /^Car loan/ }))
    const form = await screen.findByRole('form', { name: 'Edit Car loan' })
    await user.clear(within(form).getByLabelText('Last payment'))
    expect(within(form).queryByRole('status')).toBeNull()
    await user.click(within(form).getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.actions('update_bill')).toMatchObject([{ lastDueOn: null }]))
  })

  it('is kept apart once finished, with what it no longer costs, and still opens', async () => {
    const done = bill({ ...loan, anchorDate: '2026-01-14', lastDueOn: '2026-10-14', autopay: true })
    serve([phone], {
      list_bills: () => ({
        bills: [phone],
        ended: [done],
        monthlyCents: 6_000,
        subscriptionsMonthlyCents: 0,
        cardPayments: [],
      }),
    })
    renderPlanning('/spending/bills')
    const finished = await screen.findByRole('region', { name: 'Finished' })
    expect(finished).toHaveTextContent('Car loanLast payment Oct 2026$425a month, yours again')
    await userEvent.click(within(finished).getByRole('button', { name: /^Car loan/ }))
    const form = await screen.findByRole('form', { name: 'Edit Car loan' })
    expect(within(form).getByRole('status')).toHaveTextContent('Nothing is left to pay')
  })

  it('shows nothing finished until something is', async () => {
    serve()
    renderPlanning('/spending/bills')
    await billsCard()
    expect(screen.queryByRole('region', { name: 'Finished' })).toBeNull()
  })
})

describe('Bills', () => {
  it('draws the bills by size, names the two biggest and gives each row its color and share', async () => {
    const rent = bill({ name: 'Rent', amountCents: 150_000, anchorDate: '2026-12-01' })
    serve([phone, rent, netflix])
    renderPlanning('/spending/bills')
    const card = await billsCard()
    // Rent $1,500, phone $60 and Netflix $15.49 come to $1,575.49 a month.
    const strip = card.querySelector('.share-strip')!
    expect(strip).toHaveAttribute('aria-hidden', 'true')
    expect(strip.querySelectorAll('.share-part')).toHaveLength(3)
    expect(within(card).getByText('Rent and Phone are 99% of it.')).toBeInTheDocument()
    const rows = within(card).getAllByRole('button', { name: /Monthly/ })
    expect(rows.map((row) => row.querySelector('.small.muted')!.textContent)).toEqual([
      'Monthly, autopay · 4% of your bills',
      'Monthly · 95% of your bills',
    ])
  })

  it('lists bills with how often, when due and the monthly totals, subscriptions apart', async () => {
    serve()
    renderPlanning('/spending/bills')
    expect(await screen.findByRole('heading', { level: 1, name: 'Bills and ahead' })).toBeVisible()
    const card = within(await billsCard())
    expect(card.getByText(/a month,/)).toHaveTextContent(
      'About $60 a month, $75 with subscriptions',
    )
    const phoneRow = card.getByRole('button', { name: /Phone/ })
    expect(phoneRow).toHaveTextContent('Monthly, autopay')
    expect(phoneRow).toHaveTextContent('$60.00')
    expect(phoneRow).toHaveTextContent('Due in 3 days')
    // Netflix is a subscription, so it is listed with the subscriptions, not here.
    expect(card.queryByRole('button', { name: /Netflix/ })).toBeNull()
    const subs = within(screen.getByRole('region', { name: 'Each subscription' }))
    expect(subs.getByRole('link', { name: /Netflix/ })).toHaveAttribute(
      'href',
      '/spending/bills?bill=bill-netflix',
    )
  })

  it('says so when there are no bills', async () => {
    serve([])
    renderPlanning('/spending/bills')
    expect(await screen.findByText(/No bills yet/)).toBeInTheDocument()
    expect(screen.queryByText(/a month, with/)).not.toBeInTheDocument()
  })

  it('adds a bill', async () => {
    const server = serve([])
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a bill' }))
    const form = within(screen.getByRole('form', { name: 'New bill' }))
    const add = form.getByRole('button', { name: 'Add bill' })
    expect(add).toBeDisabled()

    await user.type(form.getByLabelText('Name'), 'Gym')
    await user.type(form.getByRole('textbox', { name: 'Amount' }), '45')
    await user.selectOptions(form.getByRole('combobox', { name: 'How often' }), 'Every 2 weeks')
    await user.type(form.getByLabelText('Match payments by'), '  gold gym ')
    await user.selectOptions(form.getByRole('combobox', { name: 'Category' }), 'Streaming')
    await user.click(form.getByRole('button', { name: 'Subscription' }))
    await user.click(form.getByRole('switch', { name: 'Autopay' }))
    await user.clear(form.getByLabelText('Next due'))
    await user.type(form.getByLabelText('Next due'), '2026-12-01')
    // Income categories are not offered for a bill.
    expect(form.queryByRole('option', { name: 'Paycheck' })).not.toBeInTheDocument()
    await user.click(add)

    await waitFor(() => expect(server.actions('create_bill')).toHaveLength(1))
    expect(server.actions('create_bill')[0]).toEqual({
      name: 'Gym',
      kind: 'subscription',
      amountCents: 4500,
      cadence: 'biweek',
      anchorDate: '2026-12-01',
      matchPattern: 'gold gym',
      categoryId: streaming.id,
      autopay: true,
      lastDueOn: null,
      averageCents: null,
      financing: null,
    })
    await waitFor(() =>
      expect(screen.queryByRole('form', { name: 'New bill' })).not.toBeInTheDocument(),
    )
    // Added as a subscription, it is listed with the subscriptions.
    const subs = await screen.findByRole('region', { name: 'Each subscription' })
    expect(within(subs).getByRole('link', { name: /Gym/ })).toBeInTheDocument()
  })

  it('sends no pattern when it is left blank, and closes on cancel', async () => {
    const server = serve([])
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a bill' }))
    const form = within(screen.getByRole('form', { name: 'New bill' }))
    await user.type(form.getByLabelText('Name'), 'Rent')
    await user.type(form.getByRole('textbox', { name: 'Amount' }), '1500')
    await user.type(form.getByLabelText('Match payments by'), '   ')
    await user.click(form.getByRole('button', { name: 'Add bill' }))
    await waitFor(() => expect(server.actions('create_bill')).toHaveLength(1))
    expect(server.actions('create_bill')[0]).toMatchObject({ matchPattern: null })

    await user.click(screen.getByRole('button', { name: 'Add a bill' }))
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('form', { name: 'New bill' })).not.toBeInTheDocument()
  })

  it('sends no amount when only other fields changed, so an old figure is never sent back', async () => {
    const server = serve()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /Phone/ }))
    const form = within(screen.getByRole('form', { name: 'Edit Phone' }))
    await user.clear(form.getByLabelText('Name'))
    await user.type(form.getByLabelText('Name'), 'Mobile')
    await user.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.actions('update_bill')).toHaveLength(1))
    const sent = server.actions('update_bill')[0]!
    expect(sent).toMatchObject({ id: phone.id, name: 'Mobile', autopay: true })
    expect(sent).not.toHaveProperty('amountCents')
  })

  it('edits a bill, changing only what the form holds', async () => {
    const server = serve()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /Phone/ }))
    const form = within(screen.getByRole('form', { name: 'Edit Phone' }))
    const amount = form.getByRole('textbox', { name: 'Amount' })
    expect(amount).toHaveValue('60')
    await user.clear(amount)
    await user.type(amount, '65.50')
    await user.click(form.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(server.actions('update_bill')).toHaveLength(1))
    expect(server.actions('update_bill')[0]).toMatchObject({
      id: phone.id,
      name: 'Phone',
      amountCents: 6550,
      anchorDate: '2026-11-20',
      autopay: true,
    })
  })

  it('opens straight onto a bill from its address, as the weeks ahead link to it', async () => {
    serve()
    renderPlanning(`/spending/bills?bill=${netflix.id}`)
    expect(await screen.findByRole('form', { name: 'Edit Netflix' })).toBeInTheDocument()
    const user = userEvent.setup()
    // Another bill opened instead takes its place.
    await user.click(within(await billsCard()).getByRole('button', { name: /Phone/ }))
    expect(screen.getByRole('form', { name: 'Edit Phone' })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect(screen.queryByRole('form', { name: /Edit/ })).not.toBeInTheDocument()
  })

  it('takes a cancelled subscription off, to be warned of if it charges again', async () => {
    const server = serve([bill({ ...phone, kind: 'subscription' })])
    renderPlanning(`/spending/bills?bill=${phone.id}`)
    const user = userEvent.setup()
    await screen.findByRole('form', { name: 'Edit Phone' })
    expect(screen.getByText(/it warns you if you are charged again/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'I cancelled it' }))
    await waitFor(() =>
      expect(server.actions('delete_bill')).toEqual([{ id: phone.id, cancelled: true }]),
    )
  })

  it('deletes a bill', async () => {
    const server = serve()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await billsCard()).getByRole('button', { name: /Phone/ }))
    await user.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(server.actions('delete_bill')).toEqual([{ id: phone.id }]))
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Bills' })).queryByRole('button', {
          name: /Phone/,
        }),
      ).not.toBeInTheDocument(),
    )
  })

  it('shows why a bill could not be saved', async () => {
    serve([], {}, { '/api/actions/create_bill': failing('Use a real date as YYYY-MM-DD') })
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(await screen.findByRole('button', { name: 'Add a bill' }))
    const form = within(screen.getByRole('form', { name: 'New bill' }))
    await user.type(form.getByLabelText('Name'), 'Rent')
    await user.type(form.getByRole('textbox', { name: 'Amount' }), '1500')
    await user.click(form.getByRole('button', { name: 'Add bill' }))
    expect(await form.findByRole('alert')).toHaveTextContent('Use a real date as YYYY-MM-DD')
  })

  it('shows why bills could not load', async () => {
    serve([], {}, { '/api/actions/list_bills': failing('Database is down', 500) })
    renderPlanning('/spending/bills')
    expect(await screen.findByText('Database is down')).toBeInTheDocument()
  })
})

describe('Recurring charges found in history', () => {
  const spotify = series({ name: 'SPOTIFY P1A2', key: 'spotify p a', typicalAmountCents: 1199 })
  const power = series({
    name: 'CITY POWER',
    key: 'city power',
    typicalAmountCents: 9000,
    amountVaries: true,
    suggestedKind: 'bill',
    categoryId: streaming.id,
    nextDate: '2026-12-02',
  })
  const pay = series({ name: 'ACME PAYROLL', direction: 'in', typicalAmountCents: 250000 })

  const suggestions = () => screen.findByRole('region', { name: 'Found in your history' })

  it('suggests repeating charges, but not paychecks', async () => {
    serve([], { find_recurring: () => [spotify, power, pay] })
    renderPlanning('/spending/bills')
    const card = within(await suggestions())
    expect(card.getByText('SPOTIFY P1A2').parentElement).toHaveTextContent(
      '$11.99 monthly, next around Nov 20',
    )
    expect(card.getByText('CITY POWER').parentElement).toHaveTextContent('About $90.00 monthly')
    expect(card.queryByText('ACME PAYROLL')).not.toBeInTheDocument()
  })

  it('says what the untracked charges come to a month, whatever their cadence', async () => {
    const insurance = series({
      name: 'ACME INSURANCE',
      cadence: 'quarter',
      typicalAmountCents: 30000,
    })
    serve([], { find_recurring: () => [spotify, power, insurance] })
    renderPlanning('/spending/bills')
    // $11.99 + $90.00 + a quarter's $300.00 over three months.
    expect(await suggestions()).toHaveTextContent(
      'SPOTIFY P1A2, CITY POWER and ACME INSURANCE repeat on a schedule, about $202 a month, ' +
        "and aren't tracked yet, so safe to spend holds nothing back for them. Track each as a bill or a subscription, or say you cancelled it.",
    )
  })

  it('says it of one charge in the singular', async () => {
    serve([], { find_recurring: () => [power] })
    renderPlanning('/spending/bills')
    expect(await suggestions()).toHaveTextContent(
      "CITY POWER repeats on a schedule, about $90 a month, and isn't tracked yet, so safe to " +
        'spend holds nothing back for it. Track it as a bill or a subscription, or say you cancelled it.',
    )
  })

  it('shows nothing when there is nothing to suggest', async () => {
    serve([], { find_recurring: () => [pay] })
    renderPlanning('/spending/bills')
    await billsCard()
    await waitFor(() => expect(screen.queryByText('Found in your history')).not.toBeInTheDocument())
  })

  /** A server where tracking makes the bill and takes the charge off the suggestions. */
  function trackingServer() {
    let found = [power]
    let bills: Bill[] = []
    const server = serve([], {
      list_bills: () => ({
        bills,
        monthlyCents: 0,
        subscriptionsMonthlyCents: 0,
        ended: [],
        cardPayments: [],
      }),
      find_recurring: () => found,
      track_recurring: (input) => {
        const tracked = bill({
          name: 'CITY POWER',
          kind: input.kind as Bill['kind'],
          amountCents: 9000,
          anchorDate: '2026-12-02',
        })
        bills = [tracked]
        found = []
        return tracked
      },
      delete_bill: (input) => {
        bills = []
        found = [power]
        return { deleted: input.id, watching: false }
      },
    })
    return server
  }

  it('tracks a suggestion as a bill in one tap, and says so in a toast', async () => {
    const server = trackingServer()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await suggestions()).getByRole('button', { name: 'Bill' }))
    expect(await screen.findByRole('status')).toHaveTextContent('CITY POWER tracked as a bill')
    expect(server.actions('track_recurring')).toEqual([{ key: 'city power', kind: 'bill' }])
    // No form to fill in: the bill is listed already, and can be opened to change it.
    expect(screen.queryByRole('form', { name: 'New bill' })).not.toBeInTheDocument()
    expect(within(await billsCard()).getByRole('button', { name: /CITY POWER/ })).toBeVisible()
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Found in your history' })).toBeNull(),
    )
  })

  it('offers Bill or Subscription on each charge, the suggested kind first', async () => {
    serve([], { find_recurring: () => [spotify, power] })
    renderPlanning('/spending/bills')
    const card = within(await suggestions())
    const spotifyAs = within(card.getByRole('group', { name: 'Track SPOTIFY P1A2 as' }))
    expect(spotifyAs.getByRole('button', { name: 'Subscription' })).toHaveClass('primary')
    expect(spotifyAs.getByRole('button', { name: 'Bill' })).not.toHaveClass('primary')
    const powerAs = within(card.getByRole('group', { name: 'Track CITY POWER as' }))
    expect(powerAs.getByRole('button', { name: 'Bill' })).toHaveClass('primary')
    expect(powerAs.getByRole('button', { name: 'Subscription' })).not.toHaveClass('primary')
  })

  it('tracks as the other kind when the owner picks it, so nothing needs editing after', async () => {
    const server = trackingServer()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await suggestions()).getByRole('button', { name: 'Subscription' }))
    expect(await screen.findByRole('status')).toHaveTextContent(
      'CITY POWER tracked as a subscription',
    )
    expect(server.actions('track_recurring')).toEqual([{ key: 'city power', kind: 'subscription' }])
  })

  it('undoes the tracking from the toast', async () => {
    const server = trackingServer()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await suggestions()).getByRole('button', { name: 'Bill' }))
    await user.click(
      within(await screen.findByRole('status')).getByRole('button', { name: 'Undo' }),
    )
    await waitFor(() => expect(server.actions('delete_bill')).toEqual([{ id: 'bill-city power' }]))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    // The charge is suggested again, and the bill is gone.
    expect(within(await suggestions()).getByText('CITY POWER')).toBeVisible()
    await waitFor(() =>
      expect(
        within(screen.getByRole('region', { name: 'Bills' })).queryByRole('button', {
          name: /CITY POWER/,
        }),
      ).toBeNull(),
    )
  })

  it('shows why Undo failed after the last suggestion was tracked and its card went', async () => {
    let found = [power]
    serve(
      [],
      {
        find_recurring: () => found,
        track_recurring: () => {
          found = []
          return bill({ name: 'CITY POWER', amountCents: 9000, anchorDate: '2026-12-02' })
        },
      },
      { '/api/actions/delete_bill': failing('Could not undo it') },
    )
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await suggestions()).getByRole('button', { name: 'Bill' }))
    // Nothing left to suggest, so the card goes; the toast stays.
    await waitFor(() =>
      expect(screen.queryByRole('region', { name: 'Found in your history' })).toBeNull(),
    )
    await user.click(
      within(await screen.findByRole('status')).getByRole('button', { name: 'Undo' }),
    )
    expect(await screen.findByText('Could not undo it')).toBeVisible()
  })

  it('closes the toast, keeping the bill', async () => {
    const server = trackingServer()
    renderPlanning('/spending/bills')
    const user = userEvent.setup()
    await user.click(within(await suggestions()).getByRole('button', { name: 'Bill' }))
    // It also goes by itself after TOAST_MS (Toast.test.tsx).
    await user.click(
      within(await screen.findByRole('status')).getByRole('button', { name: 'Close' }),
    )
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
    expect(server.actions('delete_bill')).toEqual([])
  })

  it('shows why a charge could not be tracked', async () => {
    serve(
      [],
      { find_recurring: () => [spotify] },
      { '/api/actions/track_recurring': failing('Could not track it') },
    )
    renderPlanning('/spending/bills')
    await userEvent
      .setup()
      .click(within(await suggestions()).getByRole('button', { name: 'Subscription' }))
    expect(await screen.findByText('Could not track it')).toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('stops suggesting a charge the owner ignores', async () => {
    const server = serve([], { find_recurring: () => [spotify] })
    renderPlanning('/spending/bills')
    await userEvent
      .setup()
      .click(within(await suggestions()).getByRole('button', { name: 'Ignore' }))
    await waitFor(() =>
      expect(server.actions('dismiss_recurring')).toEqual([{ key: 'spotify p a' }]),
    )
  })

  it('tells the server which subscription the owner cancelled, and offers it on no bill', async () => {
    const server = serve([], {
      find_recurring: () => [spotify, power],
      dismiss_recurring: ({ key }) => ({ dismissed: key as string }),
    })
    renderPlanning('/spending/bills')
    const cancelled = within(await suggestions()).getAllByRole('button', { name: 'I cancelled it' })
    expect(cancelled).toHaveLength(1)
    await userEvent.setup().click(cancelled[0]!)
    await waitFor(() =>
      expect(server.actions('dismiss_recurring')).toEqual([
        { key: 'spotify p a', cancelled: true },
      ]),
    )
    const toast = await screen.findByText('Leeway will warn you if SPOTIFY P1A2 charges you again')
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }))
    expect(toast).not.toBeInTheDocument()
  })

  it('shows why a charge could not be dismissed, or suggestions could not load', async () => {
    serve(
      [],
      { find_recurring: () => [spotify] },
      { '/api/actions/dismiss_recurring': failing('Try again') },
    )
    renderPlanning('/spending/bills')
    await userEvent
      .setup()
      .click(within(await suggestions()).getByRole('button', { name: 'Ignore' }))
    expect(await screen.findByText('Try again')).toBeInTheDocument()
  })

  it('shows why suggestions could not load', async () => {
    serve([], {}, { '/api/actions/find_recurring': failing('History is unavailable', 500) })
    renderPlanning('/spending/bills')
    expect(await screen.findByText('History is unavailable')).toBeInTheDocument()
  })
})

describe('Card payments', () => {
  const payment = (name: string, more = {}) => ({
    accountId: name.toLowerCase().replace(' ', '-'),
    name,
    dueDate: '2026-11-25',
    minimumCents: 3500,
    statementCents: 120000,
    overdue: false,
    ...more,
  })

  it('lists what each card still owes, from its bank, and opens the card', async () => {
    serve([], {
      list_bills: () => ({
        bills: [],
        monthlyCents: 0,
        subscriptionsMonthlyCents: 0,
        ended: [],
        cardPayments: [
          payment('Travel card', { overdue: true, dueDate: '2026-11-10' }),
          payment('Everyday card', { statementCents: 2000 }),
        ],
      }),
    })
    renderPlanning('/spending/bills')
    const card = within(await screen.findByRole('region', { name: 'Card payments' }))
    const travel = card.getByRole('link', { name: /Travel card/ })
    expect(travel).toHaveTextContent('Minimum, $1,200.00 avoids interest')
    expect(travel).toHaveTextContent('$35.00')
    expect(within(travel).getByText('Overdue since Nov 10')).toHaveClass('over')
    expect(travel).toHaveAttribute('href', '/accounts/travel-card')
    // A statement already paid down below the minimum adds nothing to say.
    const everyday = card.getByRole('link', { name: /Everyday card/ })
    expect(everyday).not.toHaveTextContent('avoids interest')
    expect(everyday).toHaveTextContent('Due')
  })

  it('shows nothing when no bank reports a payment', async () => {
    serve()
    renderPlanning('/spending/bills')
    await billsCard()
    expect(screen.queryByRole('region', { name: 'Card payments' })).toBeNull()
  })
})
