-- The card plan that splits what is spare with a starter cushion was stored
-- as "fastest", though paying statements in full clears cards sooner. It is
-- now named for what it does, "split" (savings/planSettings.ts), so the owner's
-- choice and every paycheck split kept with it move to the new name.
UPDATE settings
SET data = jsonb_set(data, '{savingsPlan,cardPlan}', '"split"')
WHERE data #>> '{savingsPlan,cardPlan}' = 'fastest';

UPDATE paycheck_plans
SET split = jsonb_set(split, '{cardPlan}', '"split"')
WHERE split ->> 'cardPlan' = 'fastest';
