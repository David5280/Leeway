// The bank login window last opened (link_sessions, 043_link_sessions.sql).
//
// Banks that sign in on their own site (Chase among them) send the owner back
// to Leeway's return page once they are done, and Plaid's window has to open
// again there with the same token to finish. On a phone that page often opens
// in the browser rather than the installed app, which keeps its own storage,
// so the token is kept here, behind the owner's sign-in, as Plaid advises.
//
// The window left open in the app asks how its sign-in stands when the owner
// comes back to it (linkTokenState), so it can close instead of waiting on a
// blank screen.

import type { Db } from '../db/pool.js'

/** How long Plaid's link tokens last, so an older window is never reopened. */
const LINK_TOKEN_HOURS = 4

/** Rows young enough that their token still works. */
const FRESH = `created_at > now() - make_interval(hours => ${LINK_TOKEN_HOURS})`

/** A login window for the return page to finish. */
export interface PendingLink {
  linkToken: string
  /** The login it reconnects, or null for a new bank. */
  connectionId: string | null
  /** That login's bank, for the return page to name; null for a new bank. */
  institutionName: string | null
}

/**
 * Where a window's sign-in stands: still open where it started, taken over
 * by the return page, saved, or gone (replaced by a newer window, or expired).
 */
export type LinkTokenState = 'waiting' | 'resumed' | 'finished' | 'gone'

/** Keeps the window just opened, in place of any earlier one. */
export async function rememberLinkToken(
  db: Db,
  linkToken: string,
  connectionId: string | null,
): Promise<void> {
  await db.query(
    `INSERT INTO link_sessions (link_token, connection_id) VALUES ($1, $2)
     ON CONFLICT (id) DO UPDATE SET link_token = EXCLUDED.link_token,
       connection_id = EXCLUDED.connection_id, state = 'waiting', created_at = now()`,
    [linkToken, connectionId],
  )
}

/**
 * Hands the window not yet saved to the return page, marking it taken over;
 * null when there is none. Asking again (the page reloaded) hands it over again.
 */
export async function resumeLink(db: Db): Promise<PendingLink | null> {
  const { rows } = await db.query<PendingLink>(
    `WITH resumed AS (
       UPDATE link_sessions SET state = 'resumed'
       WHERE state <> 'finished' AND ${FRESH}
       RETURNING link_token, connection_id
     )
     SELECT r.link_token AS "linkToken", r.connection_id AS "connectionId",
       c.institution_name AS "institutionName"
     FROM resumed r LEFT JOIN connections c ON c.id = r.connection_id`,
  )
  return rows[0] ?? null
}

/** A window still known here: where its sign-in stands, and the login it reconnects. */
export interface KnownLink {
  state: Exclude<LinkTokenState, 'gone'>
  /** Null for a new bank. */
  connectionId: string | null
}

/** The window started with `linkToken`; null once it is gone (replaced or expired). */
export async function knownLink(db: Db, linkToken: string): Promise<KnownLink | null> {
  const { rows } = await db.query<KnownLink>(
    `SELECT state, connection_id AS "connectionId" FROM link_sessions
     WHERE link_token = $1 AND ${FRESH}`,
    [linkToken],
  )
  return rows[0] ?? null
}

/** Where the sign-in a window started with `linkToken` stands. */
export async function linkTokenState(db: Db, linkToken: string): Promise<LinkTokenState> {
  return (await knownLink(db, linkToken))?.state ?? 'gone'
}

/** Marks the window's sign-in saved, so the return page has nothing left to do. */
export async function finishLinkTokens(db: Db): Promise<void> {
  await db.query("UPDATE link_sessions SET state = 'finished'")
}
