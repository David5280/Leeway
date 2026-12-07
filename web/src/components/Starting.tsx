// What Leeway shows while it starts: one large steering wheel in the middle of
// the page. The app checks the server, the session and the settings in turn,
// and every check shows this same screen, so React keeps the one wheel
// swinging throughout: it never changes size or starts its turn over.

import { Helm } from './design/Helm'
import { ErrorNote } from './ui'

/** The wheel's size while the app starts, well above the sign-in logo's 44px. */
export const STARTING_WHEEL = 72

/** The starting wheel, or why the app could not start when a check failed. */
export function Starting({ error }: { error?: unknown }) {
  return (
    <div className="auth">
      {error ? (
        <ErrorNote error={error} />
      ) : (
        <div className="starting muted" role="status">
          <Helm size={STARTING_WHEEL} />
          Loading Leeway
        </div>
      )}
    </div>
  )
}
