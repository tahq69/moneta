import type { Backup, BackupFolder, BackupReason } from '@/lib/backups'
import type { Computer, Release } from '@/lib/computer'
import { addDays } from '@/lib/forecast'

// The computer of the invented family in fakeHousehold.ts: its backups, where they are kept, and the versions of Moneta.

export const computer: Computer = {
  language: 'en',
  startWithWindows: true,
  dataFolder: 'C:\\Users\\Anna\\AppData\\Local\\Moneta',
  phone: { on: false },
}

/** What phones open once they may. */
export const ADDRESS = 'http://192.168.1.24:47800'

export const folders: BackupFolder[] = [
  { kind: 'onedrive', path: 'C:\\Users\\Anna\\OneDrive\\Moneta' },
  { kind: 'drive', path: 'E:\\Moneta' },
  { kind: 'documents', path: 'C:\\Users\\Anna\\Documents\\Moneta' },
  { kind: 'app', path: 'C:\\Users\\Anna\\AppData\\Local\\Moneta\\backups' },
]
/** What people choose in the window of Windows. */
export const picked: BackupFolder = { kind: 'other', path: 'D:\\Family\\Budget' }

export function makeBackup(at: string, reason: BackupReason, size = 2_430_000): Backup {
  return { name: `moneta-${at.replace(/[-:]/g, '').replace('T', '-').replace('Z', '')}-${reason}.db`, at, reason, size }
}

/** One for each of the last 14 days and of the 8 weeks before, and a few that people or Moneta made for a reason. */
export function backupsUntil(today: string): Backup[] {
  const daily = Array.from({ length: 14 }, (_, i) => makeBackup(`${addDays(today, -i)}T06:12:00Z`, 'auto', 2_430_000 - i * 9_000))
  const weekly = Array.from({ length: 8 }, (_, i) => makeBackup(`${addDays(today, -20 - i * 7)}T06:12:00Z`, 'auto', 2_280_000 - i * 60_000))
  return [
    ...daily,
    ...weekly,
    makeBackup(`${addDays(today, -2)}T17:40:00Z`, 'pre-update'),
    makeBackup(`${addDays(today, -9)}T18:05:00Z`, 'manual', 2_350_000),
  ].toSorted((a, b) => b.at.localeCompare(a.at))
}

export const releases: Release[] = [
  {
    version: '0.3.0',
    date: '2026-11-28',
    notes: [
      { text: 'Open Moneta on your phone while you are at home.', to: '/settings/general' },
      { text: 'Choose where your backups are kept, for example in OneDrive.', to: '/settings/backups' },
      { text: 'The list of payments opens faster.' },
    ],
  },
  {
    version: '0.2.0',
    date: '2026-10-14',
    notes: [
      { text: 'See how much money is free until payday.', to: '/' },
      { text: 'Debts now have their own page with a plan to pay them back.', to: '/debts' },
    ],
  },
  { version: '0.1.0', date: '2026-08-30', notes: [{ text: 'The first version. Welcome to Moneta!' }] },
]
