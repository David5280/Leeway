// What Home's Heads up leaves out, and hiding a row there: an account alert,
// or another row (a bank, a budget, transactions to sort) by its key. Hiding
// takes the row away at once, before the server answers, and puts it back if
// the server refuses. Only Home's list changes: the inbox still shows every
// alert.

import { useMutation, useQueryClient } from '@tanstack/react-query'
import { call, type AccountAlert, type Input, type Output } from './client'
import { useAction } from './hooks'

/** The home list's place in the cache, as useAction keys it. */
export const HOME_ALERTS_KEY = ['action', 'list_home_alerts', {}] as const

/** The home list: the alerts to show, how many are put away, and the other rows hidden today. */
export type HomeAlerts = Output<'list_home_alerts'>

/** The alerts the home screen shows: every current one, less those put away. */
export function useHomeAlerts() {
  return useAction('list_home_alerts')
}

type Target = Input<'hide_home_alert'>

/** Whether an alert is the one being hidden: one alert per kind and account, per bill and per charge. */
const isTarget = (alert: AccountAlert, target: Target) =>
  alert.kind === target.kind &&
  alert.accountId === target.accountId &&
  alert.bill?.id === target.billId &&
  alert.charge?.id === target.chargeId

/**
 * A change to the home list that shows at once, before the server answers,
 * and is put back if the server refuses. `change` says what the list looks
 * like with the change made.
 */
function useHomeChange<Target, Answer>(
  send: (target: Target) => Promise<Answer>,
  change: (home: HomeAlerts, target: Target) => HomeAlerts,
) {
  const client = useQueryClient()
  return useMutation<Answer, Error, Target, { before?: HomeAlerts }>({
    mutationFn: send,
    onMutate: async (target) => {
      // A read already on its way could land after this and bring the row back.
      await client.cancelQueries({ queryKey: HOME_ALERTS_KEY })
      const before = client.getQueryData<HomeAlerts>(HOME_ALERTS_KEY)
      client.setQueryData<HomeAlerts>(HOME_ALERTS_KEY, (home) => home && change(home, target))
      return { before }
    },
    onError: (_error, _target, context) => {
      client.setQueryData(HOME_ALERTS_KEY, context?.before)
    },
    onSettled: () => client.invalidateQueries({ queryKey: HOME_ALERTS_KEY }),
  })
}

/** Hides an account alert from the home screen, taking its row away at once. */
export function useHideHomeAlert() {
  return useHomeChange(
    (target: Target) => call('hide_home_alert', target),
    (home, target) => ({
      ...home,
      alerts: home.alerts.filter((alert) => !isTarget(alert, target)),
      hidden: home.hidden + 1,
    }),
  )
}

/**
 * Hides another Heads up row (a bank, a budget, transactions to sort) from the
 * home screen for a day, by its key, taking it away at once.
 */
export function useHideHomeItem() {
  return useHomeChange(
    (key: string) => call('hide_home_item', { key }),
    (home, key) => ({ ...home, hiddenItems: [...home.hiddenItems, key] }),
  )
}
