// GET /api/status: everything the web app needs to decide what to show first,
// in one answer, so it opens after one trip to the server and not three.

import type { FastifyInstance, FastifyRequest } from 'fastify'
import { getSettingsAction } from '../actions/settings.js'
import { canChooseAccounts } from '../bank/plaid.js'
import type { AppContext } from '../context.js'
import { getOwner } from '../domain/owner.js'
import type { SetupCodeSource } from '../lib/setupCode.js'
import { isSignedIn } from './auth.js'

/** Whose session the request carries and how they set Leeway up, or null when nobody is signed in. */
async function sessionOf(ctx: AppContext, request: FastifyRequest) {
  if (!(await isSignedIn(ctx, request))) return null
  const [owner, settings] = await Promise.all([getOwner(ctx.db), getSettingsAction.run(ctx, {})])
  return { owner, settings }
}

/**
 * Open to anyone: is there an owner, is the bank configured (and can a
 * reconnect choose its accounts again, which Plaid allows only in the US and
 * Canada), and where things are, so setup can say where to look. Where the
 * setup code came from is shown only until the owner exists; the code itself
 * never is. `session` holds what only the signed-in owner may read.
 */
export function registerStatusRoute(
  app: FastifyInstance,
  ctx: AppContext,
  about: { version: string; setupCodeFrom: SetupCodeSource },
): void {
  app.get('/api/status', async (request) => {
    const { plaid, publicUrl, platform } = ctx.config
    const [owner, session] = await Promise.all([getOwner(ctx.db), sessionOf(ctx, request)])
    return {
      version: about.version,
      hasOwner: owner !== null,
      onboarded: owner?.onboarded ?? false,
      bank: plaid
        ? {
            provider: 'plaid',
            environment: plaid.env,
            chooseAccounts: canChooseAccounts(plaid.countryCodes),
          }
        : null,
      publicUrl,
      platform,
      setupCodeFrom: owner ? null : about.setupCodeFrom,
      session,
    }
  })
}
