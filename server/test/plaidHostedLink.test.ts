// Plaid's hosted sign-in page: asking for it, and reading how it went
// (bank/plaidHostedLink.ts). No real Plaid call is ever made.

import { describe, expect, it } from 'vitest'
import { PlaidProvider } from '../src/bank/plaid.js'
import { toHostedLinkResult } from '../src/bank/plaidHostedLink.js'

const config = {
  clientId: 'client-1',
  secret: 'secret-1',
  env: 'sandbox' as const,
  countryCodes: ['US'],
  redirectUri: 'https://leeway.example/plaid/return',
}

/** A fetch that records each request body and answers every call with `body`. */
function answering(body: unknown) {
  const bodies: Record<string, unknown>[] = []
  const fetchImpl = (async (_url: string, init: RequestInit) => {
    bodies.push(JSON.parse(String(init.body)))
    return new Response(JSON.stringify(body))
  }) as typeof fetch
  return { bodies, fetchImpl }
}

const linked = {
  public_token: 'public-1',
  institution: { name: 'First Platypus Bank', institution_id: 'ins_1' },
  accounts: [{ id: 'a-1', name: 'Checking', mask: '1234', type: 'depository' }],
}

const expectedLink = {
  publicToken: 'public-1',
  institution: { id: 'ins_1', name: 'First Platypus Bank' },
  accounts: [{ name: 'Checking', mask: '1234' }],
}

describe('asking Plaid for its hosted page', () => {
  it('asks for the page only when told to, without the app return address', async () => {
    const { bodies, fetchImpl } = answering({
      link_token: 'lt-1',
      hosted_link_url: 'https://hosted.plaid.com/link/lt-1',
    })
    const plaid = new PlaidProvider(config, fetchImpl)

    expect(await plaid.createLinkToken({ accessToken: 'access-1', hosted: true })).toEqual({
      token: 'lt-1',
      hostedUrl: 'https://hosted.plaid.com/link/lt-1',
    })
    expect(bodies[0]).toMatchObject({ access_token: 'access-1', hosted_link: {} })
    // The bank would send the owner back to the app's address in the wrong browser.
    expect(bodies[0]).not.toHaveProperty('redirect_uri')

    await plaid.createLinkToken({ accessToken: 'access-1' })
    expect(bodies[1]).not.toHaveProperty('hosted_link')
    expect(bodies[1]).toMatchObject({ redirect_uri: config.redirectUri })
  })

  it('never asks Plaid to send the page by text or email', async () => {
    const { bodies, fetchImpl } = answering({ link_token: 'lt-1' })
    await new PlaidProvider(config, fetchImpl).createLinkToken({ hosted: true })
    expect(bodies[0]!.hosted_link).toEqual({})
  })

  it("falls back to Plaid's window when Plaid refuses the hosted page", async () => {
    const bodies: Record<string, unknown>[] = []
    const fetchImpl = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      bodies.push(body)
      return body.hosted_link
        ? new Response(
            JSON.stringify({ error_code: 'INVALID_FIELD', error_message: 'hosted_link' }),
            { status: 400 },
          )
        : new Response(JSON.stringify({ link_token: 'lt-1' }))
    }) as typeof fetch
    const plaid = new PlaidProvider(config, fetchImpl)
    expect(await plaid.createLinkToken({ hosted: true })).toEqual({
      token: 'lt-1',
      hostedUrl: null,
    })
    expect(bodies[1]).not.toHaveProperty('hosted_link')
    expect(bodies[1]).toMatchObject({ redirect_uri: config.redirectUri })
  })

  it.each([
    ['a failure that passes', { error_code: 'RATE_LIMIT_EXCEEDED' }, 429],
    ['an answer with no code', {}, 500],
  ])(
    'keeps the hosted page through %s, failing as it would without it',
    async (_, error, status) => {
      const bodies: Record<string, unknown>[] = []
      const fetchImpl = (async (_url: string, init: RequestInit) => {
        bodies.push(JSON.parse(String(init.body)) as Record<string, unknown>)
        return new Response(JSON.stringify(error), { status })
      }) as typeof fetch
      await expect(
        new PlaidProvider(config, fetchImpl).createLinkToken({ hosted: true }),
      ).rejects.toThrow()
      expect(bodies.every((body) => body.hosted_link)).toBe(true)
    },
  )

  it('says when Plaid gave no page', async () => {
    const { fetchImpl } = answering({ link_token: 'lt-1' })
    const plaid = new PlaidProvider(config, fetchImpl)
    expect(await plaid.createLinkToken({ hosted: true })).toEqual({
      token: 'lt-1',
      hostedUrl: null,
    })
  })

  it('reads the result of a link token from /link/token/get', async () => {
    const { bodies, fetchImpl } = answering({
      link_sessions: [
        { started_at: '2026-12-02T00:00:00Z', results: { item_add_results: [linked] } },
      ],
    })
    const plaid = new PlaidProvider(config, fetchImpl)
    expect(await plaid.getHostedLinkResult('lt-1')).toEqual({
      status: 'finished',
      link: expectedLink,
    })
    expect(bodies[0]).toMatchObject({ link_token: 'lt-1' })
  })
})

describe('reading how a hosted sign-in went', () => {
  it('waits while the page was never opened or is still open', () => {
    expect(toHostedLinkResult([])).toEqual({ status: 'waiting' })
    expect(toHostedLinkResult([{ started_at: '2026-12-02T00:00:00Z' }])).toEqual({
      status: 'waiting',
    })
  })

  it('reads the linked bank from results', () => {
    const result = toHostedLinkResult([
      { finished_at: '2026-12-02T00:05:00Z', results: { item_add_results: [linked] } },
    ])
    expect(result).toEqual({ status: 'finished', link: expectedLink })
  })

  it("reads it from Plaid's older on_success too", () => {
    const result = toHostedLinkResult([
      {
        finished_at: '2026-12-02T00:05:00Z',
        on_success: {
          public_token: 'public-1',
          metadata: { institution: linked.institution, accounts: linked.accounts },
        },
      },
    ])
    expect(result).toEqual({ status: 'finished', link: expectedLink })
  })

  it('leaves out a bank Plaid did not fully name, and fills in missing account fields', () => {
    const result = toHostedLinkResult([
      {
        results: {
          item_add_results: [
            { public_token: 'public-1', institution: { name: 'Bank' }, accounts: [{}] },
          ],
        },
      },
    ])
    expect(result).toEqual({
      status: 'finished',
      link: { publicToken: 'public-1', institution: null, accounts: [{ name: '', mask: null }] },
    })
  })

  it('says the page was closed, under either of Plaid names for it', () => {
    const exit = { finished_at: '2026-12-02T00:05:00Z', exit: { error: null } }
    const onExit = { finished_at: '2026-12-02T00:05:00Z', on_exit: { error: null } }
    expect(toHostedLinkResult([exit])).toEqual({ status: 'exited' })
    expect(toHostedLinkResult([onExit])).toEqual({ status: 'exited' })
  })

  it('reports a finish with no new bank, as a repaired login can', () => {
    expect(toHostedLinkResult([{ finished_at: '2026-12-02T00:05:00Z' }])).toEqual({
      status: 'finished',
      link: null,
    })
  })

  it('keeps a linked bank even when the page was opened again after it', () => {
    const done = { started_at: '2026-12-02T00:00:00Z', results: { item_add_results: [linked] } }
    const again = { started_at: '2026-12-02T00:03:00.5Z', exit: {} }
    expect(toHostedLinkResult([done, again])).toEqual({ status: 'finished', link: expectedLink })
  })

  it('keeps a repaired login even when the page was opened again after it', () => {
    const repaired = { started_at: '2026-12-02T00:00:00Z', finished_at: '2026-12-02T00:02:00Z' }
    const again = { started_at: '2026-12-02T00:03:00Z', exit: {} }
    const open = { started_at: '2026-12-02T00:04:00Z' }
    expect(toHostedLinkResult([repaired, again])).toEqual({ status: 'finished', link: null })
    expect(toHostedLinkResult([repaired, open])).toEqual({ status: 'finished', link: null })
  })

  it('reads what Plaid left out as unknown, under its older name too', () => {
    const bare = {
      on_success: {
        public_token: 'public-2',
        metadata: { institution: { institution_id: 'ins_9' }, accounts: [{}] },
      },
    }
    expect(toHostedLinkResult([bare])).toEqual({
      status: 'finished',
      link: { publicToken: 'public-2', institution: null, accounts: [{ name: '', mask: null }] },
    })
    const noMetadata = { on_success: { public_token: 'public-3', metadata: null } }
    expect(toHostedLinkResult([noMetadata, { exit: {} }])).toEqual({
      status: 'finished',
      link: { publicToken: 'public-3', institution: null, accounts: [] },
    })
  })

  it('goes by the session started last', () => {
    const closed = { started_at: '2026-12-02T00:00:00Z', exit: {} }
    const reopened = { started_at: '2026-12-02T00:03:00Z', results: { item_add_results: [linked] } }
    expect(toHostedLinkResult([reopened, closed])).toEqual({
      status: 'finished',
      link: expectedLink,
    })
    expect(toHostedLinkResult([closed, { started_at: '2026-12-02T00:04:00Z' }])).toEqual({
      status: 'waiting',
    })
  })
})
