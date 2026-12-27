// Every action, in one list: the HTTP API and the MCP endpoint both read it.

import type { AnyAction } from './action.js'
import {
  createAccountAction,
  deleteAccountAction,
  listAccountsAction,
  listAlertsAction,
  summarizeAccountsAction,
  updateAccountAction,
} from './accounts.js'
import { aiActions } from './ai.js'
import {
  createBillAction,
  deleteBillAction,
  dismissRecurringAction,
  findRecurringAction,
  billOfTransactionAction,
  getBillDaysAction,
  listBillsAction,
  markBillPaidAction,
  trackRecurringAction,
  updateBillAction,
} from './bills.js'
import { getBudgetAction, getSpendingLatelyAction, getSpendingLimitAction } from './budget.js'
import { getCardDirectionAction } from './cardDirection.js'
import { getPayWithAction } from './payWith.js'
import { getCardInterestAction } from './cardInterest.js'
import { hideHomeAlertAction, hideHomeItemAction, listHomeAlertsAction } from './homeAlerts.js'
import { getForecastHistoryAction } from './forecast.js'
import { horizonActions } from './horizon.js'
import { getInvestmentsAction } from './investments.js'
import { canIAffordAction, getCheckinAction, whenCanIAffordAction } from './coach.js'
import {
  answerConnectRequestAction,
  disconnectAppAction,
  getConnectRequestAction,
  listConnectedAppsAction,
} from './connectedApps.js'
import {
  createCategoryAction,
  deleteCategoryAction,
  listCategoriesAction,
  reorderCategoriesAction,
  updateCategoryAction,
} from './categories.js'
import { insightsActions } from './insights.js'
import {
  addToGoalAction,
  createGoalAction,
  deleteGoalAction,
  listGoalContributionsAction,
  listGoalsAction,
  updateGoalAction,
} from './goals.js'
import {
  changeEmergencyFundAction,
  getEmergencyFundAction,
  getGoalOrderAction,
  reorderGoalsAction,
  startEmergencyFundAction,
} from './goalPlans.js'
import { importTransactionsAction, listImportsAction, undoImportAction } from './imports.js'
import { notificationActions } from './notifications.js'
import {
  getCashFlowAction,
  getNetWorthAction,
  getWorthMovesAction,
  getAccountHistoryAction,
  listRecentBalancesAction,
  planDebtPayoffAction,
} from './planning.js'
import { confirmPayAction, getPayAction, setPayAction } from './pay.js'
import {
  getMoneyPlanAction,
  getPaycheckHistoryAction,
  getPaydayPlaybookAction,
} from './playbook.js'
import { paymentPlanActions } from './paymentPlans.js'
import { sinkingFundActions } from './sinkingFunds.js'
import { addOwnedOrOwedAction, listOwnedAndOwedAction, updateOwnedOrOwedAction } from './owned.js'
import { getIdleCashAction } from './idleCash.js'
import {
  createRuleAction,
  deleteRuleAction,
  listRulesAction,
  previewRuleAction,
  reorderRulesAction,
  updateRuleAction,
} from './rules.js'
import {
  bankLoginStateAction,
  createLinkTokenAction,
  hostedBankLoginAction,
  linkBankAction,
  listConnectionsAction,
  reconnectedBankAction,
  removeConnectionAction,
  resumeBankLoginAction,
  syncBanksAction,
} from './connections.js'
import {
  calendarStatusAction,
  connectCalendarAction,
  disconnectCalendarAction,
  getForecastAction,
  refreshCalendarAction,
} from './calendar.js'
import {
  createTripBudgetAction,
  getTripAction,
  listTripsAction,
  tripOfTransactionAction,
  updateTripBudgetAction,
} from './trips.js'
import {
  deletePaystubAction,
  getPaystubAction,
  getPaystubUseAction,
  savePaystubAction,
  savePaystubDetailAction,
} from './paystubs.js'
import { getFinancialProfileAction, summarizeSavingsAction } from './savings.js'
import {
  attachPensionAction,
  createPensionAction,
  projectRetirementAction,
  updatePensionAction,
} from './retirement.js'
import { getSettingsAction, updateSettingsAction } from './settings.js'
import { getSummaryAction, setAiSummaryAction } from './summary.js'
import {
  completeSetupAction,
  exportConfigAction,
  importConfigAction,
  starterCategoriesAction,
} from './setup.js'
import { chatActions } from './chat.js'
import { exportTaxYearAction } from './taxExport.js'
import { createTokenAction, deleteTokenAction, listTokensAction } from './tokens.js'
import { createWidgetTokenAction, getWidgetTokenAction, revokeWidgetTokenAction } from './widget.js'
import { weeklyEmailActions } from './weeklyEmail.js'
import {
  categorizeTransactionsAction,
  fileAsOwnMoneyAction,
  createTransactionAction,
  deleteTransactionAction,
  listTransactionsAction,
  getTransactionTotalsAction,
  splitTransactionAction,
  updateTransactionAction,
} from './transactions.js'
import { getTagTotalsAction, listTagsAction, tagTransactionAction } from './tags.js'

/**
 * Every action in Leeway. The HTTP API and the MCP endpoint are both built
 * from this list, which is what keeps the app and an agent at parity. A
 * module with many actions hands over its own ordered list, spread in here.
 */
export const actionList = [
  getCheckinAction,
  getSummaryAction,
  canIAffordAction,
  whenCanIAffordAction,
  getBudgetAction,
  ...insightsActions,
  getSettingsAction,
  updateSettingsAction,
  setAiSummaryAction,
  ...aiActions,
  ...chatActions,
  ...weeklyEmailActions,
  ...notificationActions,
  listCategoriesAction,
  createCategoryAction,
  updateCategoryAction,
  deleteCategoryAction,
  reorderCategoriesAction,
  listRulesAction,
  createRuleAction,
  updateRuleAction,
  deleteRuleAction,
  reorderRulesAction,
  previewRuleAction,
  listTransactionsAction,
  getTransactionTotalsAction,
  updateTransactionAction,
  splitTransactionAction,
  tagTransactionAction,
  listTagsAction,
  getTagTotalsAction,
  categorizeTransactionsAction,
  fileAsOwnMoneyAction,
  createTransactionAction,
  deleteTransactionAction,
  importTransactionsAction,
  listImportsAction,
  undoImportAction,
  listAccountsAction,
  summarizeAccountsAction,
  listAlertsAction,
  listHomeAlertsAction,
  hideHomeAlertAction,
  hideHomeItemAction,
  createAccountAction,
  updateAccountAction,
  getCardDirectionAction,
  getPayWithAction,
  getForecastHistoryAction,
  getCardInterestAction,
  deleteAccountAction,
  summarizeSavingsAction,
  getFinancialProfileAction,
  projectRetirementAction,
  createPensionAction,
  attachPensionAction,
  updatePensionAction,
  getPaystubAction,
  getPaystubUseAction,
  savePaystubAction,
  savePaystubDetailAction,
  deletePaystubAction,
  billOfTransactionAction,
  getBillDaysAction,
  listBillsAction,
  createBillAction,
  updateBillAction,
  markBillPaidAction,
  deleteBillAction,
  findRecurringAction,
  trackRecurringAction,
  dismissRecurringAction,
  listGoalsAction,
  createGoalAction,
  updateGoalAction,
  addToGoalAction,
  listGoalContributionsAction,
  deleteGoalAction,
  getGoalOrderAction,
  reorderGoalsAction,
  getEmergencyFundAction,
  startEmergencyFundAction,
  changeEmergencyFundAction,
  getNetWorthAction,
  getWorthMovesAction,
  getInvestmentsAction,
  listOwnedAndOwedAction,
  addOwnedOrOwedAction,
  updateOwnedOrOwedAction,
  getAccountHistoryAction,
  listRecentBalancesAction,
  planDebtPayoffAction,
  getCashFlowAction,
  getPaydayPlaybookAction,
  getPaycheckHistoryAction,
  getSpendingLimitAction,
  getSpendingLatelyAction,
  ...horizonActions,
  getMoneyPlanAction,
  getPayAction,
  confirmPayAction,
  setPayAction,
  ...sinkingFundActions,
  ...paymentPlanActions,
  getIdleCashAction,
  calendarStatusAction,
  connectCalendarAction,
  refreshCalendarAction,
  disconnectCalendarAction,
  getForecastAction,
  listTripsAction,
  getTripAction,
  tripOfTransactionAction,
  createTripBudgetAction,
  updateTripBudgetAction,
  listConnectionsAction,
  syncBanksAction,
  createLinkTokenAction,
  linkBankAction,
  bankLoginStateAction,
  hostedBankLoginAction,
  resumeBankLoginAction,
  reconnectedBankAction,
  removeConnectionAction,
  exportConfigAction,
  importConfigAction,
  starterCategoriesAction,
  completeSetupAction,
  listTokensAction,
  createTokenAction,
  deleteTokenAction,
  getWidgetTokenAction,
  createWidgetTokenAction,
  revokeWidgetTokenAction,
  listConnectedAppsAction,
  disconnectAppAction,
  getConnectRequestAction,
  answerConnectRequestAction,
  exportTaxYearAction,
] as const

export type Actions = (typeof actionList)[number]
export type ActionName = Actions['name']

const byName = new Map<string, AnyAction>(actionList.map((action) => [action.name, action]))

export function findAction(name: string): AnyAction | undefined {
  return byName.get(name)
}
