// The bank login window last opened (link_sessions, 043_link_sessions.sql).
//
// Banks that sign in on their own site (Chase among them) send the owner back
// to Leeway's return page once they are done, and Plaid's window has to open
// again there with the same token to finish. On a phone that page often opens
// in the browser rather than the installed app, which keeps its own storage,
// so the token is kept here, behind the owner's sign-in, as Plaid advises.

import type { Db } from '../db/pool.js'

/** How long Plaid's link tokens last, so an older window is never reopened. */
const LINK_TOKEN_HOURS = 4

/** A login window waiting to be finished. */
export interface PendingLink {
  linkToken: string
  /** The login it reconnects, or null for a new bank. */
  connectionId: string | null
  /** That login's bank, for the return page to name; null for a new bank. */
  institutionName: string | null
}

/** Keeps the window just opened, in place of any earlier one. */
export async function rememberLinkToken(
  db: Db,
  linkToken: string,
  connectionId: string | null,
): Promise<void> {
  await db.query('DELETE FROM link_sessions')
  await db.query('INSERT INTO link_sessions (link_token, connection_id) VALUES ($1, $2)', [
    linkToken,
    connectionId,
  ])
}

/** The window waiting to be finished, or null when none opened in the last few hours. */
export async function pendingLink(db: Db): Promise<PendingLink | null> {
  const { rows } = await db.query<PendingLink>(
    `SELECT s.link_token AS "linkToken", s.connection_id AS "connectionId",
       c.institution_name AS "institutionName"
     FROM link_sessions s LEFT JOIN connections c ON c.id = s.connection_id
     WHERE s.created_at > now() - make_interval(hours => $1)
     ORDER BY s.created_at DESC LIMIT 1`,
    [LINK_TOKEN_HOURS],
  )
  return rows[0] ?? null
}

/** Clears the window once its sign-in is finished, so the return page has nothing left to do. */
export async function forgetLinkTokens(db: Db): Promise<void> {
  await db.query('DELETE FROM link_sessions')
}
