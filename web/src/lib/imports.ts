// What the pages about statements show (docs/spec.md §8). The pages get these as props; when the
// API of M2 exists, its generated types replace the ones here. Files are read on the server: the
// pages send the file with a format and get back what it means.

/** What a column of a statement holds. */
export const ROLES = [
  'ignore',
  'date',
  'who',
  'description',
  'amount',
  'out',
  'in',
  'direction',
  'fee',
  'balance',
  'currency',
  'reference',
  'time',
  'paymentId',
  'accountKey',
] as const
export type Role = (typeof ROLES)[number]

export const SEPARATORS = [';', ',', '\t'] as const
export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'] as const

/** "The column with this number holds this text." */
export type LineRule = { column: number; value: string }

export type FormatSettings = {
  separator: (typeof SEPARATORS)[number]
  /** The line of the first payment, from 1. The line above it has the names of the columns. */
  firstLine: number
  decimal: ',' | '.'
  dates: (typeof DATE_FORMATS)[number]
  columns: Role[]
  /** With a "direction" column: the text that means money out. */
  outValue: string
  /** Which lines are payments, and which hold the first and the last balance. */
  payments?: LineRule
  opening?: LineRule
  closing?: LineRule
}

export type Format = {
  id: number
  name: string
  /** The bank it belongs to, for new accounts. */
  bank?: string
  /** own: made here. ready: came with Moneta and can be changed. fixed: came with Moneta and cannot. */
  kind: 'own' | 'ready' | 'fixed'
  /** A ready one that was changed here. */
  changed?: boolean
  /** Moneta has a newer version of a ready one that was changed here. */
  newer?: boolean
  /** "2026-03-05" */
  lastUsed?: string
  /** The names of the columns in its files. */
  headers: string[]
  settings: FormatSettings
}

export type StatementLine = {
  /** The line in the file, from 1. */
  line: number
  status: 'new' | 'known' | 'skipped' | 'problem'
  date?: string
  who?: string
  description?: string
  amount?: number
  fee?: number
  /** Why it cannot be read, and the column that is to blame. */
  problem?: string
  column?: number
}

/** What a file means, read with a format. */
export type Reading = {
  fileName: string
  /** The format that was used. Without it the settings are a guess. */
  format?: Format
  /** All formats that fit the file. */
  fits: Format[]
  settings: FormatSettings
  /** The first lines of the file, split into cells. */
  cells: string[][]
  lines: StatementLine[]
  from?: string
  to?: string
  opening?: number
  closing?: number
  /** The account it belongs to, if the app has an idea, and where the idea comes from. */
  account?: { id: number; why: 'key' | 'last' }
  /** The account has no payments yet: it takes the opening balance of the statement. */
  first: boolean
}

export type Batch = {
  id: number
  fileName: string
  format: string
  account: number
  from: string
  to: string
  added: number
  /** How many of them still need a category. */
  unsorted?: number
  /** How many transfers between own accounts Moneta found with them. */
  transfers?: number
  known: number
  skipped: number
  /** "2026-03-05T10:00:00Z" */
  at: string
  /** Balance of the statement and of Moneta after it, if the statement has one. */
  balance?: { statement: number; moneta: number }
}

export const countOf = (lines: StatementLine[], status: StatementLine['status']) =>
  lines.filter((l) => l.status === status).length

/** Gives a column a role. Only the description may be in several columns: any other role moves. */
export function withRole(columns: Role[], index: number, role: Role): Role[] {
  const single = role !== 'ignore' && role !== 'description'
  return columns.map((old, i) => (i === index ? role : single && old === role ? 'ignore' : old))
}

/** What a format still lacks before payments can be read with it. */
export function missingRoles({ columns, outValue }: FormatSettings): ('date' | 'amount' | 'outValue')[] {
  const has = (...roles: Role[]) => roles.some((r) => columns.includes(r))
  return [
    ...(has('date') ? [] : (['date'] as const)),
    ...(has('amount', 'out', 'in') ? [] : (['amount'] as const)),
    ...(has('direction') && !outValue.trim() ? (['outValue'] as const) : []),
  ]
}
