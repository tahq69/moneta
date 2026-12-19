import type { components } from '@/api/schema'

// What the pages about statements show (docs/spec.md §8). Files are read on the server: the pages
// send the file with a format and get back what it means. The types come from the API.

type Schemas = components['schemas']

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
] as const satisfies readonly Schemas['Settings']['columns'][number][]
export type Role = (typeof ROLES)[number]

export const SEPARATORS = [';', ',', '\t'] as const satisfies readonly Schemas['Settings']['separator'][]
/** Schedules copied from a PDF may also split their columns by spaces; statements never do. */
export const SCHEDULE_SEPARATORS = [...SEPARATORS, ' '] as const satisfies readonly Schemas['ScheduleSettings']['separator'][]
export const DATE_FORMATS = ['DD.MM.YYYY', 'YYYY-MM-DD', 'DD/MM/YYYY', 'MM/DD/YYYY'] as const satisfies readonly Schemas['Settings']['dates'][]

/** "The column with this number holds this text." */
export type LineRule = { column: number; value: string }

/** How to read the cells of a table, and what each column holds. */
export type TableSettings<R extends string> = {
  separator: (typeof SCHEDULE_SEPARATORS)[number]
  /** The line of the first payment, from 1. The line above it has the names of the columns. */
  firstLine: number
  decimal: ',' | '.'
  dates: (typeof DATE_FORMATS)[number]
  columns: R[]
}

type Table<R extends string> = {
  settings: TableSettings<R>
  /** The first lines of the file, split into cells. */
  cells: string[][]
}

/** The different texts of a column, for lists to choose from. */
export const valuesOf = ({ cells, settings }: Table<string>, column: number) =>
  [...new Set(cells.slice(settings.firstLine - 1).map((row) => row[column]))].filter(Boolean).slice(0, 20)

/** The columns by the names that stand above them in the file. */
export function columnsOf<R extends string>({ cells, settings }: Table<R>, nameless: (number: number) => string) {
  const names = cells[settings.firstLine - 2] ?? []
  return settings.columns.map((role, index) => ({ index, role, name: names[index] || nameless(index + 1) }))
}

export type FormatSettings = Schemas['Settings']
/** fixed: built into Moneta and cannot be changed, like the Swedbank Life parser of §10.3 that is still to come. */
export type Format = Omit<Schemas['Format'], 'kind'> & { kind: Schemas['Format']['kind'] | 'fixed' }
export type StatementLine = Schemas['StatementLine']
export type Reading = Omit<Schemas['Reading'], 'format' | 'fits'> & { format?: Format; fits: Format[] }
/** How many payments still need a category (rules, M4) and which transfers were found (M5) come later. */
export type Batch = Schemas['Batch'] & { unsorted?: number; transfers?: number }

export const countOf = (lines: StatementLine[], status: StatementLine['status']) =>
  lines.filter((l) => l.status === status).length

/** Gives a column a role. Only these roles may be in several columns: any other one moves. */
export function withRole<R extends string>(columns: R[], index: number, role: R, several: readonly string[] = ['ignore', 'description']): R[] {
  const single = !several.includes(role)
  return columns.map((old, i) => (i === index ? role : single && old === role ? ('ignore' as R) : old))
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
