import { DATE_FORMATS, type Batch, type Format, type FormatSettings, type Role, SEPARATORS, type StatementLine } from '@/lib/imports'

// Invented statements, and a small reader that stands in for the real one of the server: it is good enough
// to press through the prototypes, also with other simple files.

const swedbank: FormatSettings = {
  separator: ';',
  firstLine: 2,
  decimal: ',',
  dates: 'DD.MM.YYYY',
  columns: ['accountKey', 'ignore', 'date', 'who', 'description', 'amount', 'currency', 'direction', 'reference'],
  outValue: 'D',
  payments: { column: 1, value: '20' },
  opening: { column: 1, value: '10' },
  closing: { column: 1, value: '86' },
}

const revolut: FormatSettings = {
  separator: ',',
  firstLine: 2,
  decimal: '.',
  dates: 'YYYY-MM-DD',
  columns: ['ignore', 'date', 'time', 'who', 'amount', 'fee', 'currency', 'ignore', 'balance'],
  outValue: '',
  payments: { column: 7, value: 'COMPLETED' },
}

const SWEDBANK = 'Account;Row type;Date;Beneficiary;Details;Amount;Currency;Debit/Credit;Reference'
const REVOLUT = 'Type,Completed Date,Started Date,Description,Amount,Fee,Currency,State,Balance'
const DEBIT_CREDIT = 'Date;Payee;Purpose;Debit;Credit;Balance'

export const formats: Format[] = [
  { id: 1, name: 'Swedbank', bank: 'Swedbank', kind: 'ready', lastUsed: '2026-11-03', headers: SWEDBANK.split(';'), settings: swedbank },
  { id: 2, name: 'Revolut', bank: 'Revolut', kind: 'ready', changed: true, newer: true, lastUsed: '2026-11-01', headers: REVOLUT.split(','), settings: revolut },
  { id: 3, name: 'Swedbank Life', bank: 'Swedbank Life', kind: 'fixed', headers: [], settings: { ...swedbank, columns: [] } },
  {
    id: 4,
    name: 'Harbour Bank',
    kind: 'own',
    lastUsed: '2026-09-12',
    headers: ['Day', 'Name', 'Sum'],
    settings: { ...swedbank, columns: ['date', 'who', 'amount'], outValue: '', payments: undefined, opening: undefined, closing: undefined },
  },
]

export const batches: Batch[] = [
  { id: 3, fileName: 'statement-october.csv', format: 'Swedbank', account: 1, from: '2026-10-01', to: '2026-10-31', added: 64, known: 3, skipped: 1, at: '2026-11-03T18:20:00Z', balance: { statement: 1240_55, moneta: 1240_55 } },
  { id: 2, fileName: 'account-statement_2026-10.csv', format: 'Revolut', account: 7, from: '2026-10-01', to: '2026-10-31', added: 21, known: 0, skipped: 2, at: '2026-11-01T09:05:00Z', balance: { statement: 363_90, moneta: 318_90 } },
  { id: 1, fileName: 'statement-september.csv', format: 'Swedbank', account: 1, from: '2026-09-01', to: '2026-09-30', added: 1, known: 0, skipped: 0, at: '2026-10-02T17:41:00Z' },
]

type Payment = [day: string, who: string, what: string, cents: number]

const november: Payment[] = [
  ['30', 'Corner Shop', 'Card payment', -18_40],
  ['31', 'Harbour Energy', 'Electricity, October', -64_12],
  ['03', 'Northwind Ltd', 'Salary, October', 1480_00],
  ['04', 'Corner Shop', 'Card payment', -32_75],
  ['05', 'City Transport', 'Monthly ticket', -30_00],
  ['05', 'Bakery on the Square', 'Card payment', -4_60],
  ['05', 'Bakery on the Square', 'Card payment', -4_60],
  ['07', 'Green Pharmacy', 'Card payment', -12_99],
  ['09', 'Jānis', 'For the holidays', 150_00],
  ['10', 'Parkside Flats', 'Rent, November', -520_00],
  ['12', 'Corner Shop', 'Card payment', -41_08],
  ['14', 'Little Feet Shoes', 'Card payment', -39_90],
  ['17', 'Fuel Stop 24', 'Card payment', -55_30],
  ['19', 'Corner Shop', 'Card payment', -27_64],
  ['21', 'Cinema Riverside', 'Tickets', -22_00],
  ['24', 'Quick Net', 'Internet, November', -19_99],
  ['26', 'Corner Shop', 'Card payment', -36_15],
]
const date = (day: string) => `${day}.${Number(day) > 29 ? '10' : '11'}.2026`
const comma = (cents: number) => (cents / 100).toFixed(2).replace('.', ',')

function swedbankFile(opening: number, payments = november) {
  const start = 'LV00TEST0000000001234'
  const line = (type: number, day: string, who: string, what: string, cents: number, ref = '') =>
    [start, type, date(day), who, what, comma(Math.abs(cents)), 'EUR', cents < 0 ? 'D' : 'K', ref].join(';')
  const closing = payments.reduce((sum, [, , , cents]) => sum + cents, opening)
  return [
    SWEDBANK,
    line(10, '30', '', 'Opening balance', opening),
    ...payments.map(([day, who, what, cents], i) => line(20, day, who, what, cents, `2026${1000 + i}`)),
    line(82, '26', '', 'Turnover', 0),
    line(86, '26', '', 'Closing balance', closing),
  ].join('\n')
}

const file = (name: string, text: string) => new File([text], name, { type: 'text/csv' })

/** Already in Moneta: the last two payments of October. */
export const knownPayments = new Set([key(1, '2026-10-30', -18_40), key(1, '2026-10-31', -64_12)])
function key(account: number, day: string, amount: number) {
  return `${account}|${day}|${amount}`
}

export const files = {
  swedbank: file('statement-november.csv', swedbankFile(1240_55 + 18_40 + 64_12)),
  /** A statement before this one was never imported: 45.00 are missing in Moneta. */
  gap: file('statement-november.csv', swedbankFile(1240_55 + 18_40 + 64_12 - 45_00)),
  nothingNew: file('statement-30-31-october.csv', swedbankFile(1240_55 + 18_40 + 64_12, november.slice(0, 2))),
  damaged: file('statement-november.csv', swedbankFile(1240_55 + 18_40 + 64_12).replace('09.11.2026', '9 nov').replace('41,08', '41,o8')),
  revolut: file(
    'account-statement_2026-11.csv',
    [
      REVOLUT,
      'CARD_PAYMENT,2026-11-02 10:22:11,2026-11-01 18:03:00,Corner Café,-7.40,0.00,EUR,COMPLETED,311.50',
      'TOPUP,2026-11-04 08:00:00,2026-11-04 08:00:00,Top-up by *1234,200.00,0.00,EUR,COMPLETED,511.50',
      'CARD_PAYMENT,2026-11-06 12:41:09,2026-11-05 20:15:00,Old Town Bistro,-38.20,0.00,EUR,COMPLETED,473.30',
      'CARD_PAYMENT,,2026-11-07 09:30:00,Hotel Seaside,-120.00,0.00,EUR,REVERTED,',
      'ATM,2026-11-09 15:02:44,2026-11-09 15:02:40,Cash withdrawal,-50.00,1.50,EUR,COMPLETED,421.80',
    ].join('\n'),
  ),
  /** A bank that Moneta does not know: money out and in have columns of their own. */
  unknown: file(
    'export.csv',
    [
      'Account statement',
      DEBIT_CREDIT,
      '02.11.2026;Corner Shop;Card payment;14,20;;985,80',
      '03.11.2026;Northwind Ltd;Salary;;1 250,00;2235,80',
      '05.11.2026;Harbour Energy;Electricity;58,35;;2177,45',
      '08.11.2026;Green Pharmacy;Card payment;9,15;;2168,30',
      '11.11.2026;Fuel Stop 24;Card payment;47,00;;2121,30',
      '15.11.2026;Mia;Pocket money;10,00;;2111,30',
      ';Total;;138,70;1 250,00;',
    ].join('\n'),
  ),
  photo: new File(['not a statement'], 'holiday.jpg', { type: 'image/jpeg' }),
}

export function splitCells(text: string, separator: string) {
  return text
    .split(/\r?\n/)
    .filter((line) => line.trim())
    .map((line) => line.split(separator).map((cell) => cell.trim()))
}

const DATES: Record<FormatSettings['dates'], RegExp> = {
  'DD.MM.YYYY': /^(?<d>\d\d)\.(?<m>\d\d)\.(?<y>\d{4})/,
  'YYYY-MM-DD': /^(?<y>\d{4})-(?<m>\d\d)-(?<d>\d\d)/,
  'DD/MM/YYYY': /^(?<d>\d\d)\/(?<m>\d\d)\/(?<y>\d{4})/,
  'MM/DD/YYYY': /^(?<m>\d\d)\/(?<d>\d\d)\/(?<y>\d{4})/,
}

export function readDate(text: string, dates: FormatSettings['dates']) {
  const { y, m, d } = DATES[dates].exec(text)?.groups ?? {}
  return y && Number(m) <= 12 && Number(d) <= 31 ? `${y}-${m}-${d}` : undefined
}

export function readAmount(text: string, decimal: ',' | '.') {
  const group = decimal === ',' ? '.' : ','
  const match = new RegExp(`^([-+]?)(\\d{1,3}(?:[ ${group}]\\d{3})+|\\d+)(?:\\${decimal}(\\d{1,2}))?$`).exec(text.replace(/[\u00a0]/g, ' '))
  if (!match) return undefined
  const cents = Number(match[2].replace(/\D/g, '') + (match[3] ?? '').padEnd(2, '0'))
  return match[1] === '-' ? -cents : cents
}

/** What the lines mean with these settings. */
export function readLines(cells: string[][], settings: FormatSettings, isKnown: (day: string, amount: number) => boolean) {
  const at = (role: Role) => settings.columns.indexOf(role)
  const is = (row: string[], rule?: { column: number; value: string }) => !!rule && row[rule.column] === rule.value
  const balances: { opening?: number; closing?: number } = {}

  function amountOf(row: string[]): number | { problem: string; column: number } {
    const single = at('amount')
    const column = single >= 0 ? single : row[at('out')] ? at('out') : at('in')
    const value = readAmount(row[column] ?? '', settings.decimal)
    if (value === undefined) {
      const problem = row[column] ? `“${row[column]}” is not an amount.` : 'The amount is missing.'
      return { problem, column }
    }
    const out = single < 0 ? column === at('out') : at('direction') >= 0 && row[at('direction')] === settings.outValue
    return out ? -Math.abs(value) : value
  }

  const lines = cells.flatMap((row, i): StatementLine[] => {
    const line = i + 1
    if (line < settings.firstLine) return []
    for (const name of ['opening', 'closing'] as const) {
      const amount = is(row, settings[name]) ? amountOf(row) : undefined
      if (typeof amount === 'number') balances[name] = amount
      if (amount !== undefined) return []
    }
    const text = {
      who: row[at('who')],
      description: row.filter((_, c) => settings.columns[c] === 'description').join(' ').trim(),
    }
    if (settings.payments && !is(row, settings.payments)) {
      return [{ line, status: 'skipped', ...text, problem: `It says “${row[settings.payments.column] ?? ''}”.` }]
    }
    if (at('date') < 0 || (at('amount') < 0 && at('out') < 0 && at('in') < 0)) return []
    const day = readDate(row[at('date')] ?? '', settings.dates)
    if (!day) {
      const problem = row[at('date')] ? `“${row[at('date')]}” is not a date.` : 'The date is missing.'
      return [{ line, status: 'problem', ...text, problem, column: at('date') }]
    }
    const amount = amountOf(row)
    if (typeof amount !== 'number') return [{ line, status: 'problem', ...text, date: day, ...amount }]
    const fee = readAmount(row[at('fee')] ?? '', settings.decimal) || undefined
    const balance = readAmount(row[at('balance')] ?? '', settings.decimal)
    if (balance !== undefined) {
      balances.opening ??= balance - amount + (fee ?? 0)
      balances.closing = balance
    }
    return [{ line, status: isKnown(day, amount) ? 'known' : 'new', date: day, amount, fee, ...text }]
  })
  const days = lines.flatMap((l) => l.date ?? []).sort()
  return { lines, from: days[0], to: days.at(-1), ...balances }
}

const WORDS: [Role, RegExp][] = [
  ['date', /date|datums|дата/i],
  ['who', /payee|name|beneficiary|saņēmējs|получатель/i],
  ['description', /purpose|details|description|mērķis|назначение/i],
  ['out', /debit|out/i],
  ['in', /credit|in$/i],
  ['amount', /amount|sum/i],
  ['balance', /balance|atlikums|остаток/i],
  ['currency', /currency|valūta|валюта/i],
]

/** A guess for a file that no format fits. */
export function guess(text: string): FormatSettings {
  const count = (s: string) => text.split(s).length
  const separator = SEPARATORS.reduce((best, s) => (count(s) > count(best) ? s : best))
  const cells = splitCells(text, separator)
  const dates = DATE_FORMATS.find((f) => cells.some((row) => row.some((cell) => readDate(cell, f)))) ?? 'DD.MM.YYYY'
  const first = Math.max(0, cells.findIndex((row) => row.some((cell) => readDate(cell, dates))))
  let columns: Role[] = cells[first].map(() => 'ignore')
  for (const [i, name] of (cells[first - 1] ?? []).entries()) {
    const role = WORDS.find(([role, words]) => words.test(name) && !columns.includes(role))?.[0]
    if (role) columns = columns.map((old, c) => (c === i ? role : old))
  }
  const decimal = cells[first].some((cell) => /\d,\d\d$/.test(cell)) ? ',' : '.'
  return { separator, firstLine: first + 1, decimal, dates, columns, outValue: '' }
}

export const paymentKey = key
