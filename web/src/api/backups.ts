import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Backup, BackupFolder, Contents } from '@/lib/backups'

import { api, unwrap } from './client'
import { DASHBOARD } from './dashboard'

const BACKUPS = ['backups'] as const

/** A file as the server wants it: the bytes as they are. The generated type says string for any bytes. */
async function bytesOf(file: File) {
  const body = (await file.arrayBuffer()) as unknown as string
  return {
    body,
    bodySerializer: (bytes: unknown) => bytes as ArrayBuffer,
    headers: { 'Content-Type': 'application/octet-stream' },
  }
}

export function useBackups() {
  return useQuery({ queryKey: BACKUPS, queryFn: () => unwrap(api.GET('/api/backups')) })
}

/** What people do on Settings → Backups. */
export function useBackupActions() {
  const queryClient = useQueryClient()
  // A backup, or its folder, changes what the page and "Needs your attention" say.
  const changed = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: BACKUPS }),
      queryClient.invalidateQueries({ queryKey: DASHBOARD }),
    ])

  const create = useMutation({ mutationFn: () => unwrap(api.POST('/api/backups')), onSuccess: changed })
  const remove = useMutation({
    mutationFn: ({ name }: Backup) => unwrap(api.DELETE('/api/backups/{name}', { params: { path: { name } } })),
    onSuccess: changed,
  })
  const folder = useMutation({
    mutationFn: ({ path }: BackupFolder) => unwrap(api.PUT('/api/backups/folder', { body: { path } })),
    onSuccess: changed,
  })

  return {
    onCreate: () => create.mutateAsync(),
    onDelete: (backup: Backup) => remove.mutateAsync(backup),
    onFolder: (next: BackupFolder) => folder.mutateAsync(next),
    onLook: async (source: Backup | File): Promise<Contents> =>
      unwrap(
        source instanceof File
          ? api.POST('/api/backups/look', await bytesOf(source))
          : api.POST('/api/backups/{name}/look', { params: { path: { name: source.name } } }),
      ),
    /** Everybody is logged out by it, this one too; `onLogIn` then asks who is logged in, which shows the login. */
    onRestore: async (source: Backup | File) => {
      await unwrap(
        source instanceof File
          ? api.POST('/api/backups/restore', await bytesOf(source))
          : api.POST('/api/backups/{name}/restore', { params: { path: { name: source.name } } }),
      )
    },
    onLogIn: () => queryClient.resetQueries(),
    onDownload: ({ name }: Backup) => {
      const link = document.createElement('a')
      link.href = `/api/backups/${encodeURIComponent(name)}/file`
      link.download = name
      link.click()
    },
    onPickFolder: async (): Promise<BackupFolder | undefined> =>
      (await unwrap(api.POST('/api/backups/folder/pick'))).folder,
    onOpenFolder: () => void api.POST('/api/computer/open-folder', { body: { which: 'backups' } }),
  }
}
