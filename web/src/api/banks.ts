import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api, unwrap } from './client'
import { DASHBOARD } from './dashboard'
import type { components } from './schema'

export type BankOverview = components['schemas']['BankOverview']
export type BankConnection = components['schemas']['BankConnection']
export type BankAccount = components['schemas']['BankAccount']
export type BankReading = components['schemas']['BankReading']
export type AvailableBank = components['schemas']['Bank']

const BANKS = ['banks'] as const

export function useBanks() {
  return useQuery({ queryKey: BANKS, queryFn: () => unwrap(api.GET('/api/banks')) })
}

const base64 = async (file: File) => {
  let binary = ''
  for (const byte of new Uint8Array(await file.arrayBuffer())) binary += String.fromCharCode(byte)
  return btoa(binary)
}

/** What people do on Settings → Bank connections. */
export function useBankActions() {
  const queryClient = useQueryClient()
  // A reading adds payments, so everything that shows money is asked again. A failed one is remembered too.
  async function changed<T>(request: Promise<T>): Promise<T> {
    try {
      return await request
    } finally {
      await Promise.all(
        [BANKS, DASHBOARD, ['imports'], ['accounts'], ['transactions']].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      )
    }
  }
  const at = (id: number) => ({ params: { path: { id } } })

  return {
    onSaveKey: async (file: File, appId: string) =>
      changed(unwrap(api.PUT('/api/banks/key', { body: { fileName: file.name, appId, content: await base64(file) } }))),
    onDeleteKey: () => changed(unwrap(api.DELETE('/api/banks/key'))),
    onBanks: () => unwrap(api.GET('/api/banks/available')),
    /** Leaves Moneta for the page of the bank. */
    onConnect: async (bank: string) => {
      const { url } = await unwrap(api.POST('/api/banks/logins', { body: { bank, from: window.location.origin } }))
      window.location.assign(url)
    },
    onFinish: (state: string, code: string) => changed(unwrap(api.POST('/api/banks/logins/finish', { body: { state, code } }))),
    onDisconnect: (id: number) => changed(unwrap(api.DELETE('/api/banks/connections/{id}', at(id)))),
    onMatch: (id: number, account: number) => changed(unwrap(api.PUT('/api/banks/accounts/{id}/match', { ...at(id), body: { account } }))),
    onAuto: (id: number, auto: boolean) => changed(unwrap(api.PUT('/api/banks/accounts/{id}/auto', { ...at(id), body: { auto } }))),
    onPreview: (id: number) => unwrap(api.POST('/api/banks/accounts/{id}/preview', at(id))),
    onUpdate: (id: number, take: string[] = []) => changed(unwrap(api.POST('/api/banks/accounts/{id}/update', { ...at(id), body: { take } }))),
    onAddHeld: (id: number) => changed(unwrap(api.POST('/api/banks/held/{id}/add', at(id)))),
    onLeaveOut: (id: number) => changed(unwrap(api.POST('/api/banks/held/{id}/leave-out', at(id)))),
  }
}
