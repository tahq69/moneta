import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router'
import { createContext, useContext, useState } from 'react'

import { AppLayout } from '@/components/AppLayout'
import type { Account, Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import { type InstalmentFields, partOf, type Plan, usualPart } from '@/lib/debts'
import type { Batch, Format } from '@/lib/imports'
import type { DebtResult, Pack, Rule } from '@/lib/rules'
import type { SavingsYear } from '@/lib/savings'
import { readFilters, type Transaction, type TransferTarget } from '@/lib/transactions'
import { AccountsPage } from '@/pages/AccountsPage'
import { DebtPage } from '@/pages/DebtPage'
import { DebtsPage } from '@/pages/DebtsPage'
import { EmptyPage } from '@/pages/EmptyPage'
import { ImportPage } from '@/pages/ImportPage'
import { RulePage } from '@/pages/RulePage'
import { SavingsPage } from '@/pages/SavingsPage'
import { SchedulePage } from '@/pages/SchedulePage'
import { CategoriesPage } from '@/pages/settings/CategoriesPage'
import { ImportFormatsPage } from '@/pages/settings/ImportFormatsPage'
import { MembersPage } from '@/pages/settings/MembersPage'
import { RulesPage } from '@/pages/settings/RulesPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'
import { TransactionsPage } from '@/pages/TransactionsPage'

import { type FakeDebt, TODAY } from './fakeDebts'
import { accounts as someAccounts, fakeActions, people as somePeople } from './fakeHousehold'
import { useFakeDebts } from './useFakeDebts'
import { useFakeImports } from './useFakeImports'
import { useFakeRules } from './useFakeRules'
import { useFakeSavings } from './useFakeSavings'
import { useFakeTransactions } from './useFakeTransactions'

type Props = {
  path:
    | '/accounts'
    | '/debts'
    | `/debts/${number}`
    | `/debts/${number}/schedule`
    | '/import'
    | '/savings'
    | '/transactions'
    | `/transactions?${string}`
    | '/rules/new'
    | `/rules/new?${string}`
    | `/rules/${number}`
    | '/settings/rules'
    | '/settings/categories'
    | '/settings/members'
    | '/settings/import-profiles'
  accounts?: Account[]
  people?: Person[]
  batches?: Batch[]
  formats?: Format[]
  transactions?: Transaction[]
  categories?: Category[]
  rules?: Rule[]
  packs?: Pack[]
  savings?: SavingsYear[]
  debts?: FakeDebt[]
  plan?: Plan
  schedules?: Record<number, InstalmentFields[]>
  /** The data never comes. */
  loading?: boolean
  /** The data could not be loaded, until "Try again". */
  error?: string
  /** Saving and removing are refused with this message. */
  refuse?: string
}

const Household = createContext<ReturnType<typeof useHousehold> | null>(null)

function useHousehold({ accounts: a = someAccounts, people: p = somePeople, loading, error, refuse, ...lists }: Props) {
  const [accounts, setAccounts] = useState(a)
  const [people, setPeople] = useState(p)
  const [failed, setFailed] = useState(!!error)
  const actions = fakeActions(setAccounts, setPeople)
  const imports = useFakeImports({ batches: lists.batches, formats: lists.formats, accounts, setAccounts, refuse })
  const payments = useFakeTransactions({ transactions: lists.transactions, categories: lists.categories, refuse })
  const debts = useFakeDebts({ debts: lists.debts, plan: lists.plan, schedules: lists.schedules, payments, refuse })
  const rules = useFakeRules({ rules: lists.rules, packs: lists.packs, payments, debts: debts.debts, accounts, people, refuse })
  const savings = useFakeSavings({ years: lists.savings, refuse })
  const refused = () => Promise.reject(new Error(refuse))
  return {
    accounts,
    people: people.map((person) => ({ ...person, accounts: accounts.filter((x) => x.owner === person.id).length })),
    imports,
    payments,
    debts,
    rules,
    savings,
    loading,
    error: failed ? error : undefined,
    retry: () => setFailed(false),
    actions: refuse
      ? {
          ...actions,
          saveAccount: refused,
          archiveAccount: refused,
          deleteAccount: refused,
          forgetName: refused,
          savePerson: refused,
          removePerson: refused,
        }
      : actions,
  }
}

function Accounts() {
  const { accounts, people, loading, error, retry, actions } = useContext(Household)!
  return (
    <AccountsPage
      data={loading ? undefined : { accounts, people }}
      error={error}
      onRetry={retry}
      onSave={actions.saveAccount}
      onArchive={actions.archiveAccount}
      onDelete={actions.deleteAccount}
      onForget={actions.forgetName}
    />
  )
}

function Members() {
  const { people, loading, error, retry, actions } = useContext(Household)!
  return (
    <MembersPage
      people={loading ? undefined : people}
      error={error}
      onRetry={retry}
      onSave={actions.savePerson}
      onRemove={actions.removePerson}
    />
  )
}

function Import() {
  const { accounts, people, imports, loading, error, retry, actions } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ImportPage
      data={loading ? undefined : { accounts, people, batches: imports.batches, formats: imports.formats }}
      error={error}
      onRetry={retry}
      onSaveAccount={actions.saveAccount}
      onOpenAccounts={() => void navigate({ to: '/accounts' })}
      onOpenUnsorted={() => void navigate({ to: '/transactions', search: { category: 'none' } as never })}
      onOpenTransfers={({ account }) =>
        void navigate({ to: '/transactions', search: { account, kind: 'transfer' } as never })
      }
      {...imports.actions}
    />
  )
}

function ImportFormats() {
  const { imports, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <ImportFormatsPage
      formats={loading ? undefined : imports.formats}
      error={error}
      onRetry={retry}
      onOpenImport={() => void navigate({ to: '/import' })}
      {...imports.formatActions}
    />
  )
}

function Transactions() {
  const { accounts, people, payments, debts, rules, loading, error, retry } = useContext(Household)!
  const filters = readFilters(useSearch({ strict: false }))
  const navigate = useNavigate()
  const { data, onMore } = payments.read(filters)
  return (
    <TransactionsPage
      filters={filters}
      data={loading ? undefined : { ...data, debts: debts.debts, rule: rules.nameOf(filters.rule), accounts, people }}
      error={error}
      onRetry={retry}
      onFilters={(next) => void navigate({ to: '/transactions', search: next as never, resetScroll: false })}
      onMore={onMore}
      onOpenImport={() => void navigate({ to: '/import' })}
      onMakeRule={({ id, category, transfer, debt }) =>
        void navigate({ to: '/rules/new' as never, search: { payment: id, category, transfer: transfer?.with, debt: debt?.id } as never })
      }
      onOpenDebt={(id) => void navigate({ to: (id ? `/debts/${id}` : '/debts') as never })}
      onOpenRule={(id) => void navigate({ to: `/rules/${id}` as never })}
      onRelease={rules.onRelease}
      {...payments.actions}
      {...debts.paymentActions}
    />
  )
}

function RuleOne() {
  const { accounts, people, payments, debts, rules, loading, error, retry } = useContext(Household)!
  const { history } = useRouter()
  const navigate = useNavigate()
  const { id } = useParams({ strict: false }) as { id?: string }
  const search = useSearch({ strict: false }) as { payment?: number; category?: number; transfer?: TransferTarget; debt?: number }
  // As it was when the page opened: saving changes it, and the page still slides away.
  const [rule] = useState(() => rules.rules.find((r) => r.id === Number(id)))
  const [payment] = useState(() => payments.transactions.find((x) => x.id === search.payment))
  const { categories, recent } = payments
  const { category, transfer } = search
  const debt = debts.debts.find((d) => d.id === search.debt)
  const pays: DebtResult | undefined = debt && { to: debt.id, part: payment?.debt ? partOf(payment) : usualPart(debt) }
  return (
    <RulePage
      data={loading ? undefined : { payment, rule, category, transfer, debt: pays, categories, recent, debts: debts.debts, accounts, people }}
      error={error}
      onRetry={retry}
      onPreview={(draft) => rules.onPreview(draft, rule)}
      onSave={(draft, extras) => rules.onSave(draft, extras, rule)}
      onOnly={rules.onOnly}
      onBack={() =>
        history.canGoBack() ? history.back() : void navigate({ to: (payment ? '/transactions' : '/settings/rules') as never })
      }
    />
  )
}

function Savings() {
  const { accounts, people, savings, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <SavingsPage
      data={loading ? undefined : { ...savings.data, accounts, people }}
      error={error}
      onRetry={retry}
      onOpenAccounts={() => void navigate({ to: '/accounts' })}
      onOpenPayment={({ date, from, to }) =>
        void navigate({
          to: '/transactions',
          search: { month: date.slice(0, 7), account: from === 'outside' ? to : from, kind: 'transfer' } as never,
        })
      }
      {...savings.actions}
    />
  )
}

function Debts() {
  const { debts, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <DebtsPage
      data={loading ? undefined : debts.overview}
      error={error}
      onRetry={retry}
      onOpen={({ id }) => void navigate({ to: `/debts/${id}` as never })}
      {...debts.actions}
    />
  )
}

function DebtOne() {
  const { accounts, people, debts, rules, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  // A debt that was deleted is still on the page while that closes.
  const now = debts.details(id)
  const [last, setLast] = useState(now)
  if (now && now.debt !== last?.debt && JSON.stringify(now) !== JSON.stringify(last)) setLast(now)
  const details = now ?? last
  const own = rules.rules.filter(
    ({ debt }) => debt && (debt.to === id || (debt.to === 'reference' && details?.debt.reference && details.payments.some((p) => p.transaction.by?.source === 'rule'))),
  )
  const search = { month: 'all', debt: id }
  return (
    <DebtPage
      data={loading || !details ? undefined : { ...details, rules: own, today: TODAY, accounts, people }}
      error={error}
      onRetry={retry}
      onBack={() => void navigate({ to: '/debts' })}
      onImportSchedule={() => void navigate({ to: `/debts/${id}/schedule` as never })}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { ...search, month: date.slice(0, 7) } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions', search: (details?.payments.length ? search : {}) as never })}
      onOpenRule={(rule) => void navigate({ to: `/rules/${rule.id}` as never })}
      onMakeRule={() => void navigate({ to: '/rules/new' as never, search: { debt: id } as never })}
      {...debts.actionsOf(id)}
    />
  )
}

function Schedule() {
  const { debts, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  const id = Number((useParams({ strict: false }) as { id?: string }).id)
  return (
    <SchedulePage
      debt={loading ? undefined : debts.debts.find((d) => d.id === id)}
      error={error}
      onRetry={retry}
      onRead={debts.onReadSchedule}
      onSave={(reading) => debts.onSaveSchedule(id, reading)}
      onBack={() => void navigate({ to: `/debts/${id}` as never })}
    />
  )
}

function Rules() {
  const { accounts, people, payments, debts, rules, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <RulesPage
      data={loading ? undefined : { rules: rules.rules, packs: rules.packs, categories: payments.categories, debts: debts.debts, accounts, people }}
      error={error}
      onRetry={retry}
      onNew={() => void navigate({ to: '/rules/new' as never })}
      onChange={({ id }) => void navigate({ to: `/rules/${id}` as never })}
      onOpenPayments={({ id }) => void navigate({ to: '/transactions', search: { month: 'all', rule: id } as never })}
      {...rules.listActions}
    />
  )
}

function Categories() {
  const { payments, loading, error, retry } = useContext(Household)!
  return (
    <CategoriesPage
      categories={loading ? undefined : payments.categories}
      error={error}
      onRetry={retry}
      {...payments.categoryActions}
    />
  )
}

function createPrototypeRouter(path: string) {
  const root = createRootRoute({ component: AppLayout, notFoundComponent: () => <EmptyPage text="empty.dashboard" /> })
  const settings = createRoute({
    getParentRoute: () => root,
    path: '/settings',
    component: SettingsLayout,
    staticData: { title: 'nav.settings' },
  })
  return createRouter({
    routeTree: root.addChildren([
      createRoute({
        getParentRoute: () => root,
        path: '/accounts',
        component: Accounts,
        staticData: { title: 'nav.accounts' },
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/import',
        component: Import,
        staticData: { title: 'nav.import' },
      }),
      createRoute({
        getParentRoute: () => root,
        path: '/transactions',
        component: Transactions,
        staticData: { title: 'nav.transactions' },
      }),
      createRoute({ getParentRoute: () => root, path: '/debts', component: Debts, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/debts/$id', component: DebtOne, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/debts/$id/schedule', component: Schedule, staticData: { title: 'nav.debts' } }),
      createRoute({ getParentRoute: () => root, path: '/savings', component: Savings, staticData: { title: 'nav.savings' } }),
      createRoute({ getParentRoute: () => root, path: '/rules/new', component: RuleOne, staticData: { title: 'settings.rules' } }),
      createRoute({ getParentRoute: () => root, path: '/rules/$id', component: RuleOne, staticData: { title: 'settings.rules' } }),
      settings.addChildren([
        createRoute({ getParentRoute: () => settings, path: '/rules', component: Rules }),
        createRoute({ getParentRoute: () => settings, path: '/categories', component: Categories }),
        createRoute({ getParentRoute: () => settings, path: '/members', component: Members }),
        createRoute({ getParentRoute: () => settings, path: '/import-profiles', component: ImportFormats }),
      ]),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
}

/** Pages whose API does not exist yet, inside the app's layout and on invented data that can be changed. */
export function PrototypeStory(props: Props) {
  const [router] = useState(() => createPrototypeRouter(props.path))
  return (
    <Household value={useHousehold(props)}>
      <RouterProvider router={router as never} />
    </Household>
  )
}
