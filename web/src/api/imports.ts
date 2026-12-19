import { useQuery, useQueryClient } from '@tanstack/react-query'

import type { Source } from '@/components/SourceField'
import type { Batch, Format, FormatSettings } from '@/lib/imports'

import { api, unwrap } from './client'

// Statements are read on the server: the page sends the file with how to read it and gets back what it means.
const FORMATS = ['formats'] as const
const BATCHES = ['imports'] as const
// An import changes balances, statement keys and whether accounts have payments.
const ACCOUNTS = ['accounts'] as const

/** How to read a statement: with a format or with settings that are not saved yet. Payments are compared with the account. */
export type How = { format?: number; settings?: FormatSettings; account?: number }

/** The bytes of a file or of pasted text, as base64 for the JSON body. */
async function toBody(source: Source) {
  const bytes = typeof source === 'string' ? new TextEncoder().encode(source) : new Uint8Array(await source.arrayBuffer())
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return { fileName: typeof source === 'string' ? '' : source.name, content: btoa(binary) }
}

export function useFormats() {
  return useQuery({ queryKey: FORMATS, queryFn: () => unwrap(api.GET('/api/formats')) })
}

export function useBatches() {
  return useQuery({ queryKey: BATCHES, queryFn: () => unwrap(api.GET('/api/imports')) })
}

export function useImportActions() {
  const queryClient = useQueryClient()
  const changed = async <T,>(call: Promise<T>, keys: readonly (readonly string[])[]) => {
    const result = await call
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return result
  }
  return {
    /** Only looks at the file; nothing is saved. */
    read: async (source: Source, how: How = {}) =>
      unwrap(api.POST('/api/imports/read', { body: { ...(await toBody(source)), ...how } })),
    import: async (source: Source, how: { format: number; account: number }) =>
      changed(unwrap(api.POST('/api/imports', { body: { ...(await toBody(source)), ...how } })), [BATCHES, ACCOUNTS, FORMATS]),
    undo: ({ id }: Batch) => changed(unwrap(api.DELETE('/api/imports/{id}', { params: { path: { id } } })), [BATCHES, ACCOUNTS]),
    saveFormat: (body: Pick<Format, 'name' | 'headers' | 'settings'>, old?: Format) =>
      changed(
        old
          ? unwrap(api.PUT('/api/formats/{id}', { params: { path: { id: old.id } }, body }))
          : unwrap(api.POST('/api/formats', { body })),
        [FORMATS],
      ),
    renameFormat: ({ id }: Format, name: string) =>
      changed(unwrap(api.PUT('/api/formats/{id}/name', { params: { path: { id } }, body: { name } })), [FORMATS]),
    resetFormat: ({ id }: Format) => changed(unwrap(api.POST('/api/formats/{id}/reset', { params: { path: { id } } })), [FORMATS]),
    deleteFormat: ({ id }: Format) => changed(unwrap(api.DELETE('/api/formats/{id}', { params: { path: { id } } })), [FORMATS]),
  }
}
