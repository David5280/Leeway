// A forecast as get_forecast_history keeps one: the example Horizon's own,
// on an earlier day, with whatever was different then.

import { forecastOf, type Forecast } from '../../../server/src/domain/horizon/forecast'
import type { Horizon } from '../horizon/outcome'
import type { ForecastDay } from '../horizon/lookBack'

export const forecastOn = (
  day: string,
  horizon: Horizon,
  was: Partial<Forecast> = {},
): ForecastDay => ({ day, ...forecastOf(horizon)!, ...was })
