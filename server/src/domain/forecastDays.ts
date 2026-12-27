// What Leeway expected, day by day, so it can say whether the owner's dates
// are getting closer. Every forecast is worked out afresh when it is read
// (horizon/read.ts), so the only place an old one lives is here: one a day,
// never changed after. Today's own forecast is always get_horizon's.

import type { Db } from '../db/pool.js'
import { readingOnce } from '../db/readOnce.js'
import type { IsoDate } from '../lib/dates.js'
import { forecastOf, type Forecast, type ForecastDay } from './horizon/forecast.js'
import { readHorizon } from './horizon/read.js'
import type { Settings } from './settings.js'

/** The most weeks looked back over. */
const WEEKS_BACK = 26

/** Keeps today's forecast if none is kept yet; true when one was. */
export async function keepForecast(
  db: Db,
  settings: Settings,
  today: IsoDate,
  now: Date,
): Promise<boolean> {
  const kept = await db.query('SELECT 1 FROM forecast_days WHERE day = $1', [today])
  if (kept.rows.length > 0) return false
  const forecast = forecastOf(await readingOnce(() => readHorizon(db, settings, today, now)))
  if (!forecast) return false
  await db.query(
    'INSERT INTO forecast_days (day, forecast) VALUES ($1, $2) ON CONFLICT (day) DO NOTHING',
    [today, JSON.stringify(forecast)],
  )
  return true
}

/** The latest forecast kept in each week back from today, oldest first. */
export async function readForecastWeeks(db: Db, today: IsoDate): Promise<ForecastDay[]> {
  const { rows } = await db.query<{ day: IsoDate; forecast: Forecast }>(
    `SELECT DISTINCT ON (($1::date - day) / 7) day, forecast
     FROM forecast_days WHERE day <= $1::date AND day > $1::date - $2 * 7
     ORDER BY ($1::date - day) / 7 DESC, day DESC`,
    [today, WEEKS_BACK],
  )
  return rows.map(({ day, forecast }) => ({ day, ...forecast }))
}
