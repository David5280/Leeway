-- What Leeway expected on each day: when the cards and each goal would be
-- done. The months ahead are worked out afresh on every read, so without this
-- nothing could say whether they are getting closer. One row a day, kept by
-- the server (domain/forecastDays.ts).
CREATE TABLE IF NOT EXISTS forecast_days (
  day date PRIMARY KEY,
  forecast jsonb NOT NULL
);
