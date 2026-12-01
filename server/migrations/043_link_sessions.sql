-- The bank login window last opened, so a sign-in the bank sends back to
-- Leeway can be finished there (Plaid's OAuth redirect). On a phone the bank
-- often sends the owner back to the browser, not the installed app, so the
-- window's token has to live here rather than in the app that opened it.
-- One row at most: opening the window again replaces it, and finishing the
-- sign-in clears it.
CREATE TABLE link_sessions (
  link_token text PRIMARY KEY,
  -- The login being reconnected, or null for a new bank.
  connection_id uuid REFERENCES connections (id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now()
);
