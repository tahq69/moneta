import { useRef, useState } from 'react'

import type { Account } from '@/lib/accounts'
import { type Batch, countOf, type Format, type Reading } from '@/lib/imports'
import type { Source } from '@/components/SourceField'
import type { How } from '@/api/imports'
import type { ImportPage } from '@/pages/ImportPage'

import { batches as someBatches, formats as someFormats, guess, knownPayments, paymentKey, readLines, splitCells } from './fakeStatements'

type Options = {
  batches?: Batch[]
  formats?: Format[]
  accounts: Account[]
  setAccounts: (change: (old: Account[]) => Account[]) => void
  /** Saving is refused with this message. */
  refuse?: string
}
type Actions = Omit<Parameters<typeof ImportPage>[0], 'data' | 'error' | 'onRetry' | 'onSaveAccount' | 'onOpenAccounts' | 'onOpenUnsorted' | 'onOpenTransfers'>

const soon = () => new Promise((resolve) => setTimeout(resolve, 300))

/** Formats, imports and their actions, on lists that live as long as the story. */
export function useFakeImports({ batches: b = someBatches, formats: f = someFormats, accounts, setAccounts, refuse }: Options) {
  const [batches, setBatches] = useState(b)
  const [formats, showFormats] = useState(f)
  // The page reads a file with a format right after saving it, before the list on the screen has it.
  const current = useRef(f)
  const setFormats = (list: Format[]) => showFormats((current.current = list))
  const [known, setKnown] = useState(knownPayments)

  async function read(source: Source, how: How = {}): Promise<Reading> {
    await soon()
    const text = typeof source === 'string' ? source : await source.text()
    if (!/\d\d.*\n/.test(text)) {
      throw new Error('There are no payments in this file. Download the statement from your bank as CSV and try again.')
    }
    const first = text.split(/\r?\n/).find((line) => line.trim()) ?? ''
    const fits = current.current.filter((x) => x.headers.length && x.headers.join(x.settings.separator) === first)
    const format = how.settings ? undefined : current.current.find((x) => x.id === how.format) ?? (fits.length === 1 ? fits[0] : undefined)
    const settings = { ...(how.settings ?? format?.settings ?? guess(text)) }
    const cells = splitCells(text, settings.separator)
    const width = Math.max(...cells.map((row) => row.length))
    settings.columns = Array.from({ length: width }, (_, i) => settings.columns[i] ?? 'ignore')
    const suggested = format && (format.id === 1 ? { id: 1, why: 'key' as const } : format.id === 2 ? { id: 7, why: 'last' as const } : undefined)
    const account = how.account ?? accounts.find((a) => a.id === suggested?.id)?.id ?? 0
    return {
      fileName: typeof source === 'string' ? '' : source.name,
      format,
      fits,
      settings,
      cells: cells.slice(0, 30),
      ...readLines(cells, settings, (day, amount) => known.has(paymentKey(account, day, amount))),
      account: suggested,
      first: !accounts.find((a) => a.id === account)?.hasPayments,
      connected: false,
    }
  }

  const actions: Actions = {
    onRead: read,
    async onSaveFormat(fields, old) {
      await soon()
      if (refuse) throw new Error(refuse)
      const format: Format = old
        ? { ...old, ...fields, changed: old.kind === 'ready' }
        : { id: Math.max(0, ...formats.map((x) => x.id)) + 1, kind: 'own', ...fields }
      setFormats(old ? formats.map((x) => (x.id === old.id ? format : x)) : [...formats, format])
      return format
    },
    async onImport(source, how) {
      const reading = await read(source, how)
      await soon()
      if (refuse) throw new Error(refuse)
      const account = accounts.find((a) => a.id === how.account)!
      const fresh = reading.lines.filter((l) => l.status === 'new')
      const start = reading.first ? (reading.opening ?? account.balance) : account.balance
      const moneta = fresh.reduce((sum, l) => sum + l.amount! - (l.fee ?? 0), start)
      const batch: Batch = {
        id: Math.max(0, ...batches.map((x) => x.id)) + 1,
        fileName: reading.fileName,
        format: reading.format!.name,
        account: account.id,
        from: reading.from!,
        to: reading.to!,
        added: fresh.length,
        unsorted: Math.min(fresh.length, 3),
        transfers: Math.min(fresh.length, 2),
        known: countOf(reading.lines, 'known'),
        skipped: countOf(reading.lines, 'skipped') + countOf(reading.lines, 'problem'),
        at: '2026-12-01T18:30:00Z',
        balance: reading.closing === undefined ? undefined : { statement: reading.closing, moneta },
      }
      setBatches((list) => [batch, ...list])
      setKnown((old) => new Set([...old, ...fresh.map((l) => paymentKey(account.id, l.date!, l.amount!))]))
      setAccounts((list) => list.map((a) => (a.id === account.id ? { ...a, balance: moneta, hasPayments: true } : a)))
      return batch
    },
    async onUndo(batch) {
      await soon()
      if (refuse) throw new Error(refuse)
      setBatches((list) => list.filter((x) => x.id !== batch.id))
      setKnown(knownPayments)
    },
  }

  const change = async (format: Format, next: Partial<Format> | undefined) => {
    await soon()
    if (refuse) throw new Error(refuse)
    setFormats(current.current.flatMap((x) => (x.id !== format.id ? [x] : next ? [{ ...x, ...next }] : [])))
  }
  return {
    batches,
    formats,
    actions,
    formatActions: {
      onRename: (format: Format, name: string) => change(format, { name }),
      onReset: (format: Format) => change(format, { changed: false, newer: false }),
      onDelete: (format: Format) => change(format, undefined),
    },
  }
}
