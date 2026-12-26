import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { paths } from '../../routes'
import { A, B, C, card, checking, everyAccount, pickBox, server } from '../../test/accounts'
import { renderSignedIn, settingsWith } from '../../test/fake'
import { ComparePage } from './ComparePage'

afterEach(() => vi.unstubAllGlobals())

async function openCompare(accounts = everyAccount, accountSelection: string[] = []) {
  server(accounts)
  const settings = settingsWith({ accountSelection })
  renderSignedIn(<ComparePage />, { route: paths.compareAccounts(), settings })
  await screen.findByRole('heading', { level: 1 })
}

/** The answer as it is now: it takes the place of the page's name once the accounts are in. */
const heading = () => screen.getByRole('heading', { level: 1 })

describe('Compare accounts in the new look', () => {
  it('says what every account comes to until one is ticked, then the ones that are', async () => {
    await openCompare()
    await waitFor(() => expect(heading()).toHaveTextContent('Your 3 accounts come to $11,200'))
    expect(screen.getByText(/^They hold/)).toHaveTextContent('They hold $11,500 and owe $300.')
    await userEvent.click(pickBox('Everyday'))
    await waitFor(() => expect(heading()).toHaveTextContent('Everyday comes to $2,500'))
    await userEvent.click(pickBox('Travel card'))
    await waitFor(() =>
      expect(heading()).toHaveTextContent('Everyday and Travel card come to $2,200'),
    )
  })

  it('counts more than two instead of naming each', async () => {
    await openCompare(everyAccount, [A, B, C])
    await waitFor(() => expect(heading()).toHaveTextContent('These 3 accounts come to $11,200'))
  })

  it('shows what is owed in its own color, and says nothing more of accounts all alike', async () => {
    await openCompare([checking, card], [C])
    await waitFor(() => expect(heading()).toHaveTextContent('Travel card comes to'))
    expect(heading().querySelector('.hz-tone-owe')).not.toBeNull()
    expect(screen.queryByText(/^They hold/)).toBeNull()
  })

  it('is only named with a single account, and leads home', async () => {
    await openCompare([checking])
    expect(await screen.findByText(/Comparing needs two or more accounts/)).toBeInTheDocument()
    expect(heading()).toHaveTextContent('Compare accounts')
    expect(document.querySelector('.hz-back a')).toHaveAttribute('href', '/')
  })
})
