-- Heads up rows on the home screen that are not account alerts (a bank to
-- reconnect, a budget over or on pace to be, transactions to sort), hidden
-- there by the owner. Each is kept by the key the home screen gives it and
-- comes back after a day if it still holds. The inbox still lists it.
CREATE TABLE home_item_hides (
  key text PRIMARY KEY,
  hidden_at timestamptz NOT NULL
);
