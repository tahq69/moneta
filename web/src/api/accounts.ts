import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Account, AccountFields, KnownName, Person, PersonFields } from '@/lib/accounts'

import { api, SESSION_KEY, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']

// People and accounts change together: who owns how many accounts, and the names of accounts.
const PEOPLE = ['people'] as const
const ACCOUNTS = ['accounts'] as const

/** The API leaves the owner out for an account of the whole household; the pages call that 'shared'. */
const fromApi = ({ owner, ...account }: Schemas['Account']): Account => ({ ...account, owner: owner ?? 'shared' })

export const toApi = ({ owner, ...fields }: AccountFields): Schemas['AccountFields'] => ({
  ...fields,
  owner: owner === 'shared' ? undefined : owner,
})

export function usePeople() {
  return useQuery({ queryKey: PEOPLE, queryFn: () => unwrap(api.GET('/api/people')) })
}

export function useAccounts() {
  return useQuery({ queryKey: ACCOUNTS, queryFn: async () => (await unwrap(api.GET('/api/accounts'))).map(fromApi) })
}

/** Runs a change and asks again for everything it may have changed. */
function useChange() {
  const queryClient = useQueryClient()
  return async <T>(call: Promise<T>, also: readonly (readonly string[])[] = []) => {
    const result = await call
    await Promise.all([PEOPLE, ACCOUNTS, ...also].map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return result
  }
}

export function usePeopleActions() {
  const change = useChange()
  // The person who is logged in may have changed their own name.
  const changed = (call: Promise<unknown>) => change(call, [SESSION_KEY])
  return {
    save: (body: PersonFields, person?: Person) =>
      changed(
        person
          ? unwrap(api.PUT('/api/people/{id}', { params: { path: { id: person.id } }, body }))
          : unwrap(api.POST('/api/people', { body })),
      ),
    remove: ({ id }: Person) => changed(unwrap(api.DELETE('/api/people/{id}', { params: { path: { id } } }))),
  }
}

export function useAccountActions() {
  const change = useChange()
  return {
    save: async (fields: AccountFields, account?: Account) =>
      fromApi(
        await change(
          account
            ? unwrap(api.PUT('/api/accounts/{id}', { params: { path: { id: account.id } }, body: toApi(fields) }))
            : unwrap(api.POST('/api/accounts', { body: toApi(fields) })),
        ),
      ),
    archive: ({ id }: Account, archived: boolean) =>
      change(unwrap(api.PUT('/api/accounts/{id}/archived', { params: { path: { id } }, body: { archived } }))),
    remove: ({ id }: Account) => change(unwrap(api.DELETE('/api/accounts/{id}', { params: { path: { id } } }))),
    /** An account number from a statement, or a name learned from a transfer. */
    forget: ({ id }: Account, { id: known, from }: KnownName) =>
      change(unwrap(api.DELETE('/api/accounts/{id}/known/{known}', { params: { path: { id, known }, query: { from } } }))),
  }
}
