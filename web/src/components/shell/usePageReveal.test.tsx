// Whether a page is ready to show (usePageReveal.ts): at once when its data
// is in hand, otherwise once its first loads end, after a short settle, or at
// the cap; never held back by a refresh; and each new address waits anew.

import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query'
import { act, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { REVEAL_CAP_MS, REVEAL_SETTLE_MS, usePageReveal } from './usePageReveal'

/** A load that answers only when its test says so. */
function deferred<T>() {
  let answer: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => (answer = resolve))
  return { promise, answer }
}

interface Loads {
  place: string
  first: () => Promise<string>
  second?: () => Promise<string>
}

/** The page's cards: one load, and a second that starts only once the first answers. */
function Cards({ place, first, second }: Loads) {
  const one = useQuery({ queryKey: ['one', place], queryFn: first })
  useQuery({ queryKey: ['two', place], queryFn: second, enabled: Boolean(second) && one.isSuccess })
  return null
}

/** A page as the shell holds it: its cards inside, whose loads start first. */
function Page(loads: Loads) {
  const ready = usePageReveal(loads.place)
  return (
    <>
      <p>{ready ? 'shown' : 'waiting'}</p>
      <Cards {...loads} />
    </>
  )
}

/** Renders the page, giving back its client and a way to move it to another address. */
function show(props: Loads, client = new QueryClient()) {
  const view = render(
    <QueryClientProvider client={client}>
      <Page {...props} />
    </QueryClientProvider>,
  )
  const move = (next: Loads) =>
    view.rerender(
      <QueryClientProvider client={client}>
        <Page {...next} />
      </QueryClientProvider>,
    )
  return { client, move }
}

/** Lets timers and the loads' answers run. */
async function pass(ms: number) {
  await act(() => vi.advanceTimersByTimeAsync(ms))
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('a page arriving', () => {
  it('shows at once when its data is already in hand', () => {
    const client = new QueryClient()
    client.setQueryData(['one', '/home'], 'budget')
    show({ place: '/home', first: () => Promise.resolve('budget') }, client)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })

  it('waits for its first load, then a short settle', async () => {
    const load = deferred<string>()
    show({ place: '/home', first: () => load.promise })
    await pass(REVEAL_CAP_MS / 2)
    expect(screen.getByText('waiting')).toBeInTheDocument()

    load.answer('budget')
    await pass(REVEAL_SETTLE_MS - 20)
    expect(screen.getByText('waiting')).toBeInTheDocument()
    await pass(20)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })

  it('keeps waiting through a load that the first one starts', async () => {
    const second = deferred<string>()
    show({ place: '/home', first: () => Promise.resolve('budget'), second: () => second.promise })
    await pass(REVEAL_SETTLE_MS * 3)
    expect(screen.getByText('waiting')).toBeInTheDocument()

    second.answer('bills')
    await pass(REVEAL_SETTLE_MS)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })

  it('shows anyway at the cap when a load never ends', async () => {
    show({ place: '/home', first: () => new Promise<string>(() => {}) })
    await pass(REVEAL_CAP_MS - 1)
    expect(screen.getByText('waiting')).toBeInTheDocument()
    await pass(1)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })

  it('is not held back by data being refreshed', async () => {
    const client = new QueryClient()
    client.setQueryData(['one', '/home'], 'old budget')
    const refresh = deferred<string>()
    show({ place: '/home', first: () => refresh.promise }, client)
    // The stale data is refetched on arrival, but the page shows meanwhile.
    expect(client.isFetching()).toBe(1)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })

  it('waits anew at a new address, and stays shown once there', async () => {
    const { move } = show({ place: '/home', first: () => Promise.resolve('budget') })
    await pass(REVEAL_SETTLE_MS)
    expect(screen.getByText('shown')).toBeInTheDocument()

    const load = deferred<string>()
    move({ place: '/bills', first: () => load.promise })
    expect(screen.getByText('waiting')).toBeInTheDocument()
    load.answer('bills')
    await pass(REVEAL_SETTLE_MS)
    expect(screen.getByText('shown')).toBeInTheDocument()

    // A later load on the same page leaves it as it is.
    move({ place: '/bills', first: () => load.promise, second: () => new Promise(() => {}) })
    await pass(REVEAL_SETTLE_MS)
    expect(screen.getByText('shown')).toBeInTheDocument()
  })
})
