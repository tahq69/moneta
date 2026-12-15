import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useNavigate, useSearch } from '@tanstack/react-router'
import { createContext, useContext, useState } from 'react'

import { AppLayout } from '@/components/AppLayout'
import type { Account, Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import type { Batch, Format } from '@/lib/imports'
import { readFilters, type Transaction } from '@/lib/transactions'
import { AccountsPage } from '@/pages/AccountsPage'
import { EmptyPage } from '@/pages/EmptyPage'
import { ImportPage } from '@/pages/ImportPage'
import { CategoriesPage } from '@/pages/settings/CategoriesPage'
import { ImportFormatsPage } from '@/pages/settings/ImportFormatsPage'
import { MembersPage } from '@/pages/settings/MembersPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'
import { TransactionsPage } from '@/pages/TransactionsPage'

import { accounts as someAccounts, fakeActions, people as somePeople } from './fakeHousehold'
import { useFakeImports } from './useFakeImports'
import { useFakeTransactions } from './useFakeTransactions'

type Props = {
  path:
    | '/accounts'
    | '/import'
    | '/transactions'
    | `/transactions?${string}`
    | '/settings/categories'
    | '/settings/members'
    | '/settings/import-profiles'
  accounts?: Account[]
  people?: Person[]
  batches?: Batch[]
  formats?: Format[]
  transactions?: Transaction[]
  categories?: Category[]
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
  const refused = () => Promise.reject(new Error(refuse))
  return {
    accounts,
    people: people.map((person) => ({ ...person, accounts: accounts.filter((x) => x.owner === person.id).length })),
    imports,
    payments,
    loading,
    error: failed ? error : undefined,
    retry: () => setFailed(false),
    actions: refuse
      ? { ...actions, saveAccount: refused, archiveAccount: refused, deleteAccount: refused, savePerson: refused, removePerson: refused }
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
  const { accounts, people, payments, loading, error, retry } = useContext(Household)!
  const filters = readFilters(useSearch({ strict: false }))
  const navigate = useNavigate()
  const { data, onMore } = payments.read(filters)
  return (
    <TransactionsPage
      filters={filters}
      data={loading ? undefined : { ...data, accounts, people }}
      error={error}
      onRetry={retry}
      onFilters={(next) => void navigate({ to: '/transactions', search: next as never, resetScroll: false })}
      onMore={onMore}
      onOpenImport={() => void navigate({ to: '/import' })}
      {...payments.actions}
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
      settings.addChildren([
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
