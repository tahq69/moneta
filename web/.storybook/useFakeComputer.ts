import { useState } from 'react'

import type { Account } from '@/lib/accounts'
import type { Backup, BackupFolder, Contents } from '@/lib/backups'
import type { Computer, PhoneAccess } from '@/lib/computer'
import type { Transaction } from '@/lib/transactions'

import { ADDRESS, backupsUntil, computer as someComputer, folders, makeBackup, picked } from './fakeComputer'

type Options = {
  today: string
  backups?: Backup[]
  folder?: BackupFolder
  phone?: PhoneAccess
  accounts: Account[]
  transactions: Transaction[]
  /** Saving is refused with this message. */
  refuse?: string
}

const wait = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))

/** The computer with its settings and backups, as long as the story lives. Stands in for the server. */
export function useFakeComputer({ today, backups: b, folder: f = folders[0], phone, accounts, transactions, refuse }: Options) {
  const [computer, setComputer] = useState<Computer>({ ...someComputer, phone: phone ?? someComputer.phone })
  const [backups, setBackups] = useState(() => b ?? backupsUntil(today))
  const [folder, setFolder] = useState(f)

  const dates = transactions.map((x) => x.date).toSorted()
  const now: Contents = { household: 'Our home', payments: dates.length, accounts: accounts.length, newest: dates.at(-1) }

  async function save(change: () => void, ms?: number) {
    await wait(ms)
    if (refuse) throw new Error(refuse)
    change()
  }
  const add = (reason: Backup['reason']) => setBackups((list) => [makeBackup(`${today}T15:30:${String(list.length % 60).padStart(2, '0')}Z`, reason), ...list])

  return {
    computer,
    backups: { today, backups, folder, folders, now },
    general: {
      onSave: (change: Partial<Computer>) => save(() => setComputer((old) => ({ ...old, ...change }))),
      // Windows asks a question in between.
      onPhone: (on: boolean) => save(() => setComputer((old) => ({ ...old, phone: on ? { on, address: ADDRESS } : { on } })), on ? 1200 : 300),
      onOpenFolder: () => {},
    },
    actions: {
      onCreate: () => save(() => add('manual')),
      async onLook(source: Backup | File): Promise<Contents> {
        await wait()
        if (source instanceof File) {
          if (!source.name.startsWith('moneta-')) {
            throw new Error('This file is not a Moneta backup. Choose a file whose name starts with “moneta-”.')
          }
          return { household: source.name.includes('parents') ? 'Riverside 5' : 'Our home', payments: 212, accounts: 5, newest: '2026-06-30' }
        }
        const day = source.at.slice(0, 10)
        const then = dates.filter((date) => date < day)
        return { ...now, payments: then.length, newest: then.at(-1) }
      },
      onRestore: () => save(() => add('pre-restore'), 900),
      onDownload: () => {},
      onDelete: ({ name }: Backup) => save(() => setBackups((list) => list.filter((one) => one.name !== name))),
      onFolder: (next: BackupFolder) => save(() => setFolder(next)),
      onPickFolder: async () => (await wait(700), picked),
      onOpenFolder: () => {},
    },
  }
}
