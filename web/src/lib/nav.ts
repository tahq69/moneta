import {
  ArrowLeftRightIcon,
  ChartPieIcon,
  CreditCardIcon,
  FileDownIcon,
  LandmarkIcon,
  LayoutDashboardIcon,
  PiggyBankIcon,
  RepeatIcon,
  SettingsIcon,
} from 'lucide-react'

// The sections of the app (docs/spec.md §6.1).
export const SECTIONS = [
  { to: '/', title: 'nav.dashboard', icon: LayoutDashboardIcon },
  { to: '/transactions', title: 'nav.transactions', icon: ArrowLeftRightIcon },
  { to: '/debts', title: 'nav.debts', icon: CreditCardIcon },
  { to: '/savings', title: 'nav.savings', icon: PiggyBankIcon },
  { to: '/recurring', title: 'nav.recurring', icon: RepeatIcon },
  { to: '/reports', title: 'nav.reports', icon: ChartPieIcon },
  { to: '/accounts', title: 'nav.accounts', icon: LandmarkIcon },
  { to: '/import', title: 'nav.import', icon: FileDownIcon },
  { to: '/settings', title: 'nav.settings', icon: SettingsIcon },
] as const

export const SETTINGS_SECTIONS = [
  { to: '/settings/general', title: 'settings.general' },
  { to: '/settings/categories', title: 'settings.categories' },
  { to: '/settings/rules', title: 'settings.rules' },
  { to: '/settings/tags', title: 'settings.tags' },
  { to: '/settings/import-profiles', title: 'settings.importProfiles' },
  { to: '/settings/members', title: 'settings.members' },
  { to: '/settings/profile', title: 'settings.profile' },
  { to: '/settings/banks', title: 'settings.banks' },
  { to: '/settings/backups', title: 'settings.backups' },
] as const
