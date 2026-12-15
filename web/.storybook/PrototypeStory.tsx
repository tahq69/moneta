import { createMemoryHistory, createRootRoute, createRoute, createRouter, RouterProvider, useNavigate } from '@tanstack/react-router'
import { createContext, useContext, useState } from 'react'

import { AppLayout } from '@/components/AppLayout'
import type { Account, Person } from '@/lib/accounts'
import type { Batch, Format } from '@/lib/imports'
import { AccountsPage } from '@/pages/AccountsPage'
import { EmptyPage } from '@/pages/EmptyPage'
import { ImportPage } from '@/pages/ImportPage'
import { ImportFormatsPage } from '@/pages/settings/ImportFormatsPage'
import { MembersPage } from '@/pages/settings/MembersPage'
import { SettingsLayout } from '@/pages/settings/SettingsLayout'

import { accounts as someAccounts, fakeActions, people as somePeople } from './fakeHousehold'
import { useFakeImports } from './useFakeImports'

type Props = {
  path: '/accounts' | '/import' | '/settings/members' | '/settings/import-profiles'
  accounts?: Account[]
  people?: Person[]
  batches?: Batch[]
  formats?: Format[]
  /** The data never comes. */
  loading?: boolean
  /** The data could not be loaded, until "Try again". */
  error?: string
  /** Saving and removing are refused with this message. */
  refuse?: string
}

const Household = createContext<ReturnType<typeof useHousehold> | null>(null)

function useHousehold({ accounts: a = someAccounts, people: p = somePeople, batches, formats, loading, error, refuse }: Props) {
  const [accounts, setAccounts] = useState(a)
  const [people, setPeople] = useState(p)
  const [failed, setFailed] = useState(!!error)
  const actions = fakeActions(setAccounts, setPeople)
  const imports = useFakeImports({ batches, formats, accounts, setAccounts, refuse })
  const refused = () => Promise.reject(new Error(refuse))
  return {
    accounts,
    people: people.map((person) => ({ ...person, accounts: accounts.filter((x) => x.owner === person.id).length })),
    imports,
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
      settings.addChildren([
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
