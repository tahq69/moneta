import { createRootRoute, createRoute, createRouter, redirect, type RouterHistory } from '@tanstack/react-router'

import { AppLayout } from '@/components/AppLayout'
import { SECTIONS } from '@/lib/nav'
import { EmptyPage } from '@/pages/EmptyPage'
import { Accounts } from '@/pages/AccountsPage'
import { DashboardRoute } from '@/pages/DashboardPage'
import { DebtRoute } from '@/pages/DebtPage'
import { DebtsRoute } from '@/pages/DebtsPage'
import { ForecastRoute } from '@/pages/ForecastPage'
import { Import } from '@/pages/ImportPage'
import { RecurringRoute } from '@/pages/RecurringPage'
import { ScheduleRoute } from '@/pages/SchedulePage'
import { SeriesRoute } from '@/pages/SeriesPage'
import { Transactions } from '@/pages/TransactionsPage'
import { NotFoundPage } from '@/pages/NotFoundPage'
import { RuleRoute } from '@/pages/RulePage'
import { SavingsRoute } from '@/pages/SavingsPage'
import { BackupsRoute } from '@/pages/settings/BackupsPage'
import { Categories } from '@/pages/settings/CategoriesPage'
import { GeneralRoute } from '@/pages/settings/GeneralPage'
import { ImportFormats } from '@/pages/settings/ImportFormatsPage'
import { Members } from '@/pages/settings/MembersPage'
import { ProfilePage } from '@/pages/settings/ProfilePage'
import { Rules } from '@/pages/settings/RulesPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'

declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
  interface StaticDataRouteOption {
    /** i18n key of the page title in the header. */
    title?: string
  }
}

const root = createRootRoute({ component: AppLayout, notFoundComponent: NotFoundPage })

/** A section without its page yet; `name` is its key in both `nav.*` and `empty.*`. */
const section = <Path extends string>(path: Path, name: string) =>
  createRoute({
    getParentRoute: () => root,
    path,
    component: () => <EmptyPage text={`empty.${name}`} icon={SECTIONS.find((s) => s.to === path)?.icon} />,
    staticData: { title: `nav.${name}` },
  })

const settings = createRoute({
  getParentRoute: () => root,
  path: '/settings',
  component: SettingsLayout,
  staticData: { title: 'nav.settings' },
})

const settingsSection = <Path extends string>(path: Path, name: string) =>
  createRoute({
    getParentRoute: () => settings,
    path,
    component: () => <EmptyPage text={`empty.${name}`} />,
  })

const routeTree = root.addChildren([
  createRoute({ getParentRoute: () => root, path: '/', component: DashboardRoute, staticData: { title: 'nav.dashboard' } }),
  createRoute({ getParentRoute: () => root, path: '/forecast', component: ForecastRoute, staticData: { title: 'forecast.title' } }),
  createRoute({
    getParentRoute: () => root,
    path: '/transactions',
    component: Transactions,
    staticData: { title: 'nav.transactions' },
  }),
  createRoute({ getParentRoute: () => root, path: '/debts', component: DebtsRoute, staticData: { title: 'nav.debts' } }),
  createRoute({ getParentRoute: () => root, path: '/debts/$id', component: DebtRoute, staticData: { title: 'nav.debts' } }),
  createRoute({ getParentRoute: () => root, path: '/debts/$id/schedule', component: ScheduleRoute, staticData: { title: 'nav.debts' } }),
  createRoute({ getParentRoute: () => root, path: '/savings', component: SavingsRoute, staticData: { title: 'nav.savings' } }),
  createRoute({ getParentRoute: () => root, path: '/recurring', component: RecurringRoute, staticData: { title: 'nav.recurring' } }),
  createRoute({ getParentRoute: () => root, path: '/recurring/$id', component: SeriesRoute, staticData: { title: 'nav.recurring' } }),
  section('/reports', 'reports'),
  createRoute({ getParentRoute: () => root, path: '/accounts', component: Accounts, staticData: { title: 'nav.accounts' } }),
  createRoute({ getParentRoute: () => root, path: '/import', component: Import, staticData: { title: 'nav.import' } }),
  // A rule: new (from a payment: ?payment=1&category=2) or changed.
  createRoute({ getParentRoute: () => root, path: '/rules/new', component: RuleRoute, staticData: { title: 'settings.rules' } }),
  createRoute({ getParentRoute: () => root, path: '/rules/$id', component: RuleRoute, staticData: { title: 'settings.rules' } }),
  settings.addChildren([
    createRoute({
      getParentRoute: () => settings,
      path: '/',
      beforeLoad: () => {
        throw redirect({ to: '/settings/general', replace: true })
      },
    }),
    createRoute({ getParentRoute: () => settings, path: '/general', component: GeneralRoute }),
    createRoute({ getParentRoute: () => settings, path: '/categories', component: Categories }),
    createRoute({ getParentRoute: () => settings, path: '/rules', component: Rules }),
    settingsSection('/tags', 'tags'),
    createRoute({ getParentRoute: () => settings, path: '/import-profiles', component: ImportFormats }),
    createRoute({ getParentRoute: () => settings, path: '/members', component: Members }),
    createRoute({ getParentRoute: () => settings, path: '/profile', component: ProfilePage }),
    createRoute({ getParentRoute: () => settings, path: '/backups', component: BackupsRoute }),
  ]),
])

/** Storybook passes a history in memory, to open the app at any page. */
export const createAppRouter = (history?: RouterHistory) => createRouter({ routeTree, history })

export const router = createAppRouter()
