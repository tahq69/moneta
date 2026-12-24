import { createRootRoute, createRoute, createRouter, redirect, type RouterHistory } from '@tanstack/react-router'

import { AppLayout } from '@/components/AppLayout'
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
import { type BankReturn, BanksRoute } from '@/pages/settings/BanksPage'
import { GeneralRoute } from '@/pages/settings/GeneralPage'
import { ImportFormats } from '@/pages/settings/ImportFormatsPage'
import { Members } from '@/pages/settings/MembersPage'
import { ProfilePage } from '@/pages/settings/ProfilePage'
import { Rules } from '@/pages/settings/RulesPage'
import { TagsRoute } from '@/pages/settings/TagsPage'
import { ReportsRoute } from '@/pages/ReportsPage'
import { TagReportRoute } from '@/pages/TagReportPage'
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

const settings = createRoute({
  getParentRoute: () => root,
  path: '/settings',
  component: SettingsLayout,
  staticData: { title: 'nav.settings' },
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
  createRoute({ getParentRoute: () => root, path: '/reports', component: ReportsRoute, staticData: { title: 'nav.reports' } }),
  createRoute({ getParentRoute: () => root, path: '/reports/tags/$id', component: TagReportRoute, staticData: { title: 'nav.reports' } }),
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
    createRoute({ getParentRoute: () => settings, path: '/tags', component: TagsRoute }),
    createRoute({ getParentRoute: () => settings, path: '/import-profiles', component: ImportFormats }),
    createRoute({ getParentRoute: () => settings, path: '/members', component: Members }),
    createRoute({ getParentRoute: () => settings, path: '/profile', component: ProfilePage }),
    createRoute({ getParentRoute: () => settings, path: '/backups', component: BackupsRoute }),
    createRoute({
      getParentRoute: () => settings,
      path: '/banks',
      component: BanksRoute,
      // What a bank sends back after people agreed there.
      validateSearch: (search): BankReturn => ({
        code: typeof search.code === 'string' ? search.code : undefined,
        state: typeof search.state === 'string' ? search.state : undefined,
        error: typeof search.error === 'string' ? search.error : undefined,
      }),
    }),
  ]),
])

/** Storybook passes a history in memory, to open the app at any page. */
export const createAppRouter = (history?: RouterHistory) => createRouter({ routeTree, history })

export const router = createAppRouter()
