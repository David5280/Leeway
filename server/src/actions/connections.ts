// Actions for linking, syncing, repairing and removing banks. Never moves money.

import { z } from 'zod'
import {
  createLinkToken,
  linkBank,
  listConnections,
  reconnected,
  removeConnection,
} from '../domain/connections.js'
import { hostedLoginResult } from '../domain/hostedLogin.js'
import { linkTokenState, resumeLink } from '../domain/linkSessions.js'
import { syncAll, syncConnection } from '../domain/sync.js'
import { defineAction } from './action.js'

export const listConnectionsAction = defineAction({
  name: 'list_connections',
  title: 'List bank connections',
  description:
    "List linked banks with their status (active, needs_reauth when the owner must log in to the bank again, or error), last sync time and number of accounts. liabilities says whether the login shares its cards' and loans' due dates, minimums and rates: shared, none (no card or loan the bank describes), needs_consent (the owner must reconnect it once in Settings, Banks), asked, unavailable, or null before it was asked. investments says the same of what its investment and retirement accounts hold.",
  input: z.object({}),
  scope: 'read',
  surface: 'all',
  run: (ctx) => listConnections(ctx.db),
})

export const syncBanksAction = defineAction({
  name: 'sync_banks',
  title: 'Sync banks',
  description:
    'Pull the latest balances and transactions from the banks now (one connection, or all). Read-only: syncing never moves money.',
  input: z.object({ connectionId: z.uuid().optional() }),
  scope: 'write',
  surface: 'all',
  run: async (ctx, { connectionId }) => {
    const results = connectionId ? [await syncConnection(ctx, connectionId)] : await syncAll(ctx)
    ctx.afterBankUpdate?.()
    return results
  },
})

// Linking a bank needs the bank's own login window, so these live in the app only.

export const createLinkTokenAction = defineAction({
  name: 'create_link_token',
  title: 'Start linking a bank',
  description:
    "Get a token for the bank login window. Pass a connection to reconnect it instead, and chooseAccounts to let the owner change which of its accounts are shared. hosted also returns hostedLinkUrl, the login as a page on Plaid's own site, for an app whose bank sign-ins cannot hand back (see hosted_bank_login); null when Plaid gave none.",
  input: z
    .object({
      connectionId: z.uuid().optional(),
      chooseAccounts: z.boolean().optional(),
      hosted: z.boolean().optional(),
    })
    .refine((input) => !input.chooseAccounts || input.connectionId, {
      message: 'Choosing accounts needs the connection to reconnect',
      path: ['chooseAccounts'],
    }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { connectionId, chooseAccounts, hosted }) => {
    const { token, hostedUrl } = await createLinkToken(ctx, connectionId, {
      chooseAccounts,
      hosted,
    })
    return { linkToken: token, hostedLinkUrl: hostedUrl }
  },
})

export const hostedBankLoginAction = defineAction({
  name: 'hosted_bank_login',
  title: "Check a bank sign-in on Plaid's page",
  description:
    "How a bank sign-in opened on Plaid's own page stands: waiting; exited (closed without finishing); linked, with the token, bank and accounts to save with link_bank, or bank_reconnected for a reconnect; reconnected (repaired, nothing new to save); saved (already saved); or gone (replaced or expired).",
  input: z.object({ linkToken: z.string().min(1).max(200) }),
  scope: 'write',
  surface: 'app',
  run: (ctx, { linkToken }) => hostedLoginResult(ctx, linkToken),
})

export const resumeBankLoginAction = defineAction({
  name: 'resume_bank_login',
  title: 'Finish a bank sign-in',
  description:
    'Hand the bank login window last opened to the return page, when a bank that signs in on its own site sends the owner back to finish it there: its token, and the connection it reconnects (null for a new bank). Null when nothing is waiting. The window that opened it then closes.',
  input: z.object({}),
  scope: 'write',
  surface: 'app',
  run: (ctx) => resumeLink(ctx.db),
})

export const bankLoginStateAction = defineAction({
  name: 'bank_login_state',
  title: 'Check a bank sign-in',
  description:
    'Where the sign-in a login window started stands: waiting in that window, resumed on the return page, finished, or gone (replaced or expired).',
  input: z.object({ linkToken: z.string().min(1).max(200) }),
  scope: 'read',
  surface: 'app',
  run: async (ctx, { linkToken }) => ({ state: await linkTokenState(ctx.db, linkToken) }),
})

/** Plaid's ids and account names are short; the caps only keep out junk. */
const pickedBank = z.object({
  id: z.string().trim().min(1).max(100),
  name: z.string().trim().min(1).max(200),
})
const pickedAccount = z.object({
  name: z.string().max(200),
  mask: z.string().max(10).nullable(),
})

export const linkBankAction = defineAction({
  name: 'link_bank',
  title: 'Finish linking a bank',
  description:
    "Save a bank linked in the login window and pull its accounts and history. Pass the window's institution and accounts: a bank already connected is refused with duplicate_bank before Plaid counts a new login, unless allowSecondLogin confirms it is a separate login.",
  input: z.object({
    publicToken: z.string().min(1),
    institution: pickedBank.nullable().default(null),
    accounts: z.array(pickedAccount).max(100).default([]),
    allowSecondLogin: z.boolean().default(false),
  }),
  scope: 'write',
  surface: 'app',
  run: (ctx, link) => linkBank(ctx, link),
})

export const reconnectedBankAction = defineAction({
  name: 'bank_reconnected',
  title: 'Finish repairing a bank login',
  description: 'Mark a connection healthy after its login was repaired, then sync it.',
  input: z.object({ connectionId: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: (ctx, { connectionId }) => reconnected(ctx, connectionId),
})

export const removeConnectionAction = defineAction({
  name: 'remove_connection',
  title: 'Remove a bank',
  description: 'Unlink a bank and delete its accounts and transactions from Leeway.',
  input: z.object({ id: z.uuid() }),
  scope: 'write',
  surface: 'app',
  run: async (ctx, { id }) => {
    await removeConnection(ctx, id)
    return { deleted: true }
  },
})
