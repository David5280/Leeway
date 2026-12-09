// The Settings screen's groups, in menu order, gathered under a few areas so
// the menu reads as five short lists rather than one long one. This list is
// the whole menu: adding a group, or moving a section, is one change here.
// Each group gets its own address, /settings/<id>, so an id never changes
// once shipped, even when its group moves to another area.

import type { ComponentType } from 'react'
import type { IconName } from '../../components/icons'
import { AccountSection } from './Accounts'
import { AgentSection } from './Agent'
import { AiModelsSection } from './AiModels'
import { BanksSection } from './Banks'
import { BudgetingSection } from './Budgeting'
import { CalendarSection } from './Calendar'
import { ChatRulesSection } from './ChatRules'
import { DataSection } from './Data'
import { EmailSection } from './Email'
import { LayoutSection } from './Layout'
import { LookSection } from './Look'
import {
  BudgetPaceSection,
  CardPaymentsSection,
  CushionSection,
  GoalsSection,
} from './moneyPlan/MoneyPlan'
import { NotificationsSection } from './Notifications'
import { PaystubSection } from './Paystub'
import { PlanningSection } from './Planning'
import { RegionSection } from './Region'
import { SignInSection } from './SignIn'
import { TaxSection } from './Tax'
import { WidgetSection } from './Widget'
import { YourNameSection } from './YourName'

/** The menu's areas, most used first. Each group names the one it sits under. */
export const SETTINGS_AREAS = [
  { id: 'money', title: 'Your money' },
  { id: 'accounts', title: 'Accounts and data' },
  { id: 'app', title: 'App and sign-in' },
  { id: 'alerts', title: 'Alerts' },
  { id: 'ai', title: 'AI' },
] as const

export type SettingsAreaId = (typeof SETTINGS_AREAS)[number]['id']

export interface SettingsGroup {
  /** The last part of the group's address: lowercase words joined by hyphens. */
  id: string
  /** The menu label and the group's heading. */
  title: string
  /** One plain line under the heading on what the group holds. */
  description: string
  /** The area of the menu the group sits under. */
  area: SettingsAreaId
  /** The small drawing beside its menu link and heading. */
  icon: IconName
  /** The cards the group shows, top to bottom. */
  sections: readonly ComponentType[]
}

export const SETTINGS_GROUPS = [
  {
    id: 'money-plan',
    title: 'Your money plan',
    description:
      'How each paycheck is shared out. Safe to spend and every plan in Leeway follow it.',
    area: 'money',
    icon: 'piggy',
    sections: [CardPaymentsSection, CushionSection, GoalsSection, BudgetPaceSection],
  },
  {
    id: 'budgeting',
    title: 'Budgeting',
    description: 'When a period starts, pending transactions, and your currency and time zone.',
    area: 'money',
    icon: 'budgets',
    sections: [BudgetingSection, RegionSection],
  },
  {
    id: 'your-name',
    title: 'Your name',
    description: 'So money you send yourself through Zelle or Venmo never counts as income.',
    area: 'money',
    icon: 'wallet',
    sections: [YourNameSection],
  },
  {
    id: 'paystub',
    title: 'Paystub',
    description: 'Your yearly pay, taxes and retirement saving, read from a paystub you check.',
    area: 'money',
    icon: 'receipt',
    sections: [PaystubSection],
  },
  {
    id: 'planning',
    title: 'Retirement',
    description: 'Your birth year, for retirement projections.',
    area: 'money',
    icon: 'growth',
    sections: [PlanningSection],
  },
  {
    id: 'accounts',
    title: 'Accounts',
    description: 'Rename or hide accounts, set low-balance warnings, and add ones kept by hand.',
    area: 'accounts',
    icon: 'accounts',
    sections: [AccountSection],
  },
  {
    id: 'banks',
    title: 'Banks',
    description: 'Bank connections through Plaid. Read-only: Leeway never moves money.',
    area: 'accounts',
    icon: 'sync',
    sections: [BanksSection],
  },
  {
    id: 'calendar',
    title: 'Calendar',
    description: 'Connect a calendar to see trips and events coming up next to your bills.',
    area: 'accounts',
    icon: 'calendar',
    sections: [CalendarSection],
  },
  {
    id: 'data',
    title: 'Data',
    description: 'Bring in transaction history, back up your setup, and export a year for taxes.',
    area: 'accounts',
    icon: 'download',
    sections: [DataSection, TaxSection],
  },
  {
    id: 'appearance',
    title: 'Appearance',
    description: 'Theme, colors and type, and what the overview shows.',
    area: 'app',
    icon: 'palette',
    sections: [LookSection, LayoutSection],
  },
  {
    id: 'widget',
    title: 'Widget',
    description: 'Your leeway on your iPhone home screen or Mac desktop, through Scriptable.',
    area: 'app',
    icon: 'phone',
    sections: [WidgetSection],
  },
  {
    id: 'sign-in',
    title: 'Sign-in',
    description: 'Change your password, or sign out.',
    area: 'app',
    icon: 'lock',
    sections: [SignInSection],
  },
  {
    id: 'notifications',
    title: 'Notifications',
    description: 'What reaches the inbox and your devices, its thresholds, and quiet hours.',
    area: 'alerts',
    icon: 'bell',
    sections: [NotificationsSection],
  },
  {
    id: 'email',
    title: 'Email',
    description: 'A summary of your week in your inbox, with anything that needs you.',
    area: 'alerts',
    icon: 'mail',
    sections: [EmailSection],
  },
  {
    id: 'assistant',
    title: 'AI assistant',
    description: 'Connect Claude or another assistant, manage its keys, and the AI summary.',
    area: 'ai',
    icon: 'chat',
    sections: [AgentSection],
  },
  {
    id: 'ai',
    title: 'AI models',
    description: 'The Claude model for each AI job, and a monthly limit on what they spend.',
    area: 'ai',
    icon: 'sparkle',
    sections: [AiModelsSection],
  },
  {
    id: 'ask-leeway',
    title: 'Ask Leeway',
    description: 'Your own rules for how Ask Leeway answers you.',
    area: 'ai',
    icon: 'sliders',
    sections: [ChatRulesSection],
  },
] as const satisfies readonly SettingsGroup[]

export type SettingsGroupId = (typeof SETTINGS_GROUPS)[number]['id']

/** The group an address names, or undefined for none or one that does not exist. */
export function findGroup(id: string | null | undefined): SettingsGroup | undefined {
  return SETTINGS_GROUPS.find((group) => group.id === id)
}

/** The groups under one area of the menu, in menu order. */
export function groupsIn(area: SettingsAreaId): (typeof SETTINGS_GROUPS)[number][] {
  return SETTINGS_GROUPS.filter((group) => group.area === area)
}

/** The area a group sits under. */
export function areaOf(group: SettingsGroup): (typeof SETTINGS_AREAS)[number] {
  return SETTINGS_AREAS.find((area) => area.id === group.area)!
}
