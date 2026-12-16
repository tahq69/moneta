import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useNavigate, useParams, useRouter, useSearch } from '@tanstack/react-router'
import { createContext, useContext, useState } from 'react'

import { AppLayout } from '@/components/AppLayout'
import type { Account, Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import type { Batch, Format } from '@/lib/imports'
import type { Pack, Rule } from '@/lib/rules'
import type { SavingsYear } from '@/lib/savings'
import { readFilters, type Transaction, type TransferTarget } from '@/lib/transactions'
import { AccountsPage } from '@/pages/AccountsPage'
import { EmptyPage } from '@/pages/EmptyPage'
import { ImportPage } from '@/pages/ImportPage'
import { RulePage } from '@/pages/RulePage'
import { SavingsPage } from '@/pages/SavingsPage'
import { CategoriesPage } from '@/pages/settings/CategoriesPage'
import { ImportFormatsPage } from '@/pages/settings/ImportFormatsPage'
import { MembersPage } from '@/pages/settings/MembersPage'
import { RulesPage } from '@/pages/settings/RulesPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'
import { TransactionsPage } from '@/pages/TransactionsPage'

import { accounts as someAccounts, fakeActions, people as somePeople } from './fakeHousehold'
import { useFakeImports } from './useFakeImports'
import { useFakeRules } from './useFakeRules'
import { useFakeSavings } from './useFakeSavings'
import { useFakeTransactions } from './useFakeTransactions'

type Props = {
  path:
    | '/accounts'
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
  const rules = useFakeRules({ rules: lists.rules, packs: lists.packs, payments, accounts, people, refuse })
  const savings = useFakeSavings({ years: lists.savings, refuse })
  const refused = () => Promise.reject(new Error(refuse))
  return {
    accounts,
    people: people.map((person) => ({ ...person, accounts: accounts.filter((x) => x.owner === person.id).length })),
    imports,
    payments,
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
  const { accounts, people, payments, rules, loading, error, retry } = useContext(Household)!
  const filters = readFilters(useSearch({ strict: false }))
  const navigate = useNavigate()
  const { data, onMore } = payments.read(filters)
  return (
    <TransactionsPage
      filters={filters}
      data={loading ? undefined : { ...data, rule: rules.nameOf(filters.rule), accounts, people }}
      error={error}
      onRetry={retry}
      onFilters={(next) => void navigate({ to: '/transactions', search: next as never, resetScroll: false })}
      onMore={onMore}
      onOpenImport={() => void navigate({ to: '/import' })}
      onMakeRule={({ id, category, transfer }) =>
        void navigate({ to: '/rules/new' as never, search: { payment: id, category, transfer: transfer?.with } as never })
      }
      onOpenRule={(id) => void navigate({ to: `/rules/${id}` as never })}
      onRelease={rules.onRelease}
      {...payments.actions}
    />
  )
}

function RuleOne() {
  const { accounts, people, payments, rules, loading, error, retry } = useContext(Household)!
  const { history } = useRouter()
  const navigate = useNavigate()
  const { id } = useParams({ strict: false }) as { id?: string }
  const search = useSearch({ strict: false }) as { payment?: number; category?: number; transfer?: TransferTarget }
  // As it was when the page opened: saving changes it, and the page still slides away.
  const [rule] = useState(() => rules.rules.find((r) => r.id === Number(id)))
  const [payment] = useState(() => payments.transactions.find((x) => x.id === search.payment))
  const { categories, recent } = payments
  const { category, transfer } = search
  return (
    <RulePage
      data={loading ? undefined : { payment, rule, category, transfer, categories, recent, accounts, people }}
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

function Rules() {
  const { accounts, people, payments, rules, loading, error, retry } = useContext(Household)!
  const navigate = useNavigate()
  return (
    <RulesPage
      data={loading ? undefined : { rules: rules.rules, packs: rules.packs, categories: payments.categories, accounts, people }}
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
