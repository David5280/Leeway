import { fireEvent, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { CARDS } from '../../../../server/src/domain/horizon/ahead'
import { fakeServer, renderSignedIn } from '../../test/fake'
import { exampleHorizon } from '../../test/horizon'
import { ExtraMoney } from './ExtraMoney'

type Plan = NonNullable<ReturnType<typeof exampleHorizon>['ahead']>

function show(change: (ahead: Plan) => Plan = (ahead) => ahead) {
  const { today, ahead } = exampleHorizon()
  fakeServer({})
  renderSignedIn(<ExtraMoney today={today} ahead={change(ahead!)} />)
}

const region = () => screen.findByRole('region', { name: 'If extra money comes in' })
const amount = () => screen.getByRole('textbox', { name: /A refund, a bonus or a gift/ })
const fun = () => screen.getByRole('slider')
const rows = () => screen.getAllByRole('listitem').map((row) => row.textContent)

async function type(text: string) {
  await userEvent.clear(amount())
  if (text) await userEvent.type(amount(), text)
}

describe('ExtraMoney', () => {
  it('starts from an example, with a little kept for fun and the rest at work', async () => {
    show()
    await region()
    expect(rows()).toEqual([
      'What comes in$1,000',
      'For fun$100For anything you like.',
      'Old card$900Costs you 28% a year.',
    ])
    expect(screen.getByRole('status')).toHaveTextContent(/saves about \$\d+ in interest/)
  })

  it('says how much sooner the debt is gone, and what keeping more for fun costs', async () => {
    show()
    await region()
    await type('2500')
    expect(screen.getByRole('status')).toHaveTextContent(
      /^Your debt is paid off in \w+ \d{4}, (a month|\d+ months) sooner, and it saves about \$\d+ in interest\.$/,
    )
    fireEvent.change(fun(), { target: { value: '250000' } })
    expect(rows()).toEqual(['What comes in$2,500', 'For fun$2,500For anything you like.'])
    expect(screen.getByRole('status')).toHaveTextContent('All of it is for fun.')
    expect(
      screen.getByText(/Keeping it costs about .* your debt is paid off .* later\. Your call\./),
    ).toBeVisible()
    fireEvent.change(fun(), { target: { value: '0' } })
    expect(screen.getByText(/All of it goes to work\./)).toBeVisible()
  })

  it('never keeps more for fun than there is', async () => {
    show()
    await region()
    fireEvent.change(fun(), { target: { value: '90000' } })
    await type('50')
    expect(rows()[1]).toMatch(/^For fun\$50/)
  })

  it('pays the debt off today when there is enough, then the goals', async () => {
    show()
    await region()
    await type('9000')
    expect(screen.getByRole('status')).toHaveTextContent(/^It pays off your debt today and saves/)
    expect(rows().at(-1)).toMatch(/^Lake trip/)
  })

  it('says plainly when the debt date does not move', async () => {
    show()
    await region()
    await type('20')
    expect(screen.getByRole('status')).toHaveTextContent(
      /^It saves about .* Your debt is paid off in/,
    )
    expect(screen.getByText(/costs no interest\. Enjoy it\./)).toBeVisible()
  })

  it('talks of goals alone when nothing is owed', async () => {
    show((ahead) => ({
      ...ahead,
      facts: { ...ahead.facts, debts: [] },
      plan: { ...ahead.plan, doneIn: { ...ahead.plan.doneIn, [CARDS]: 0 } },
    }))
    const said = within(await region())
    expect(said.getByRole('status')).toHaveTextContent('Here is what it does for your goals.')
  })

  it('leaves it to grow when the whole list is done', async () => {
    show((ahead) => ({ ...ahead, facts: { ...ahead.facts, debts: [], goals: [] } }))
    await region()
    expect(screen.getByRole('status')).toHaveTextContent('Everything on your list is done already.')
    expect(rows().at(-1)).toMatch(/^Left to invest\$900/)
  })

  it('draws nothing until there is an amount', async () => {
    show()
    await region()
    await type('')
    expect(screen.queryByRole('list')).toBeNull()
    expect(screen.queryByRole('slider')).toBeNull()
  })
})
