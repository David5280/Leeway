// The note on money that already reached another account, in both looks' lists.

import { afterEach, expect, it, vi } from 'vitest'
import { MadeOf } from '../horizon/wealth/MadeOf'
import { MakeupCard } from '../pages/wealth/MakeupCard'
import { account, fakeServer, renderSignedIn } from '../test/fake'
import { screen, within } from '@testing-library/react'

afterEach(() => vi.unstubAllGlobals())

const checking = account({ id: 'cash', name: 'Checking', subtype: 'checking' })
const holding = { ...checking, balanceCents: 500_000, leavingCents: 200_000 }

it('counts checking without it and says so, in both looks', async () => {
  fakeServer({ list_accounts: () => [holding] })
  renderSignedIn(
    <>
      <MadeOf />
      <MakeupCard />
    </>,
  )
  const note = /^Checking leaves out \$2,000 that has already reached another account\./
  const notes = await screen.findAllByText(
    (_, one) => one?.tagName === 'P' && note.test(one.textContent),
  )
  expect(notes).toHaveLength(2)
  const cash = screen.getByRole('region', { name: 'Cash' })
  expect(within(cash).getAllByText('$3,000')).toHaveLength(2)
  expect(screen.queryByText('$5,000')).toBeNull()
})

it('says nothing when no money is on its way, or the account is hidden', async () => {
  fakeServer({ list_accounts: () => [checking, { ...holding, id: 'old', hidden: true }] })
  renderSignedIn(<MadeOf />)
  await screen.findByRole('region', { name: 'Cash' })
  expect(screen.queryByText(/leaves out/)).toBeNull()
})
