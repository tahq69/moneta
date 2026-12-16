import { daysBetween } from '@/lib/forecast'
import { localDay } from '@/lib/format'

// What Settings → Backups shows (docs/spec.md §6.11, §9.4). The page gets this as props; when the API of M9 exists, its
// generated types replace the ones here.

/** Why it was made. It is a part of the file name. */
export type BackupReason = 'auto' | 'manual' | 'pre-update' | 'pre-restore'

export type Backup = {
  /** "moneta-20261130-061200-auto.db" */
  name: string
  /** When, in UTC. */
  at: string
  reason: BackupReason
  /** Bytes. */
  size: number
}

export type FolderKind =
  /** In the data folder of Moneta. */
  | 'app'
  | 'documents'
  | 'onedrive'
  /** A USB stick or another disk. */
  | 'drive'
  | 'other'

export type BackupFolder = {
  kind: FolderKind
  path: string
  /** A stick that is not in, a cloud that is off: until it is back, backups go to the folder of Moneta. */
  missing?: boolean
}

/** What is in a budget, to see what a backup would bring back and what it would take away. */
export type Contents = {
  household: string
  payments: number
  accounts: number
  /** The day of the newest payment. */
  newest?: string
}

const LATE = 3 // days; on a weekend the computer may be off

/** What is wrong with the backups, if anything is. `backups` has the newest first. */
export function trouble(backups: Backup[], folder: BackupFolder, today: string): 'folder' | 'late' | undefined {
  if (folder.missing) return 'folder'
  const last = backups[0]
  return !last || daysBetween(localDay(last.at), today) > LATE ? 'late' : undefined
}

/** These copies are gone together with the computer. A USB stick or the cloud is not. */
export const onlyHere = ({ kind }: BackupFolder) => kind === 'app' || kind === 'documents'
