-- The bank login window last opened, so a sign-in the bank sends back to
-- Leeway can be finished there (Plaid's OAuth redirect). On a phone the bank
-- often sends the owner back to the browser, not the installed app, so the
-- window's token has to live here rather than in the app that opened it.
-- One row at most: opening the window again replaces it.
CREATE TABLE link_sessions (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  link_token text NOT NULL,
  -- The login being reconnected, or null for a new bank.
  connection_id uuid REFERENCES connections (id) ON DELETE CASCADE,
  -- waiting: open in the window that started it. resumed: the return page
  -- took it over, so that window can close. finished: the sign-in was saved.
  state text NOT NULL DEFAULT 'waiting' CHECK (state IN ('waiting', 'resumed', 'finished')),
  created_at timestamptz NOT NULL DEFAULT now()
);
