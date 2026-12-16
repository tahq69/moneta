import type { Rule } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

// What the pages of recurring payments show (docs/spec.md §6.9, §7.6). The pages get these as props; when the API
// of M7 exists, its generated types replace the ones here. The server finds the payments, the changes and the
// suggestions, and says what is due in a month.

/** How often it comes. */
export const EVERY = ['week', 'twoWeeks', 'month', 'twoMonths', 'quarter', 'halfYear', 'year'] as const
export type Every = (typeof EVERY)[number]

const STEPS: Record<Every, { days?: number; months?: number; year: number; late: number }> = {
  week: { days: 7, year: 52, late: 2 },
  twoWeeks: { days: 14, year: 26, late: 3 },
  month: { months: 1, year: 12, late: 5 },
  twoMonths: { months: 2, year: 6, late: 7 },
  quarter: { months: 3, year: 4, late: 10 },
  halfYear: { months: 6, year: 2, late: 14 },
  year: { months: 12, year: 1, late: 20 },
}

/** How many days it may come earlier or later. */
export const slackOf = (every: Every) => STEPS[every].late

const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5

/** The day this many times later, or earlier. In a shorter month it is the last day. */
export function stepDate(date: string, every: Every, times = 1): string {
  const { days, months = 0 } = STEPS[every]
  const [year, month, day] = date.split('-').map(Number)
  if (days) return new Date(Date.UTC(year, month - 1, day + days * times)).toISOString().slice(0, 10)
  const last = new Date(Date.UTC(year, month + months * times, 0)).getUTCDate()
  return new Date(Date.UTC(year, month - 1 + months * times, Math.min(day, last))).toISOString().slice(0, 10)
}

/** What it costs, or brings, in a year. */
export const perYear = (amount: number, every: Every) => amount * STEPS[every].year

/** Money out, money in, or only moved to another own account: then it is in no sum. */
export type SeriesKind = 'out' | 'in' | 'move'

export type SeriesFields = {
  name: string
  kind: SeriesKind
  every: Every
  /** The day of the next one: "2026-12-26". All others follow from it. */
  next: string
  /** Cents without a sign. */
  amount: number
  /** It is another amount each time, such as for electricity: then `amount` is about the usual one. */
  varies: boolean
  account?: number
  /** For income: the month begins with it. Only one has it. */
  payday?: boolean
}

/** While it is typed the amount may be no amount. */
export type SeriesDraft = Omit<SeriesFields, 'amount'> & { amount: number | undefined }

/** Undefined: something is still missing. */
export const readDraft = (draft: SeriesDraft): SeriesFields | undefined =>
  draft.amount && draft.amount > 0 ? { ...draft, name: draft.name.trim(), amount: draft.amount } : undefined

/** What people should know about it, and can answer. */
export type SeriesChange =
  /** The last payments were not what was expected. */
  | { kind: 'price'; from: number; to: number; on: string }
  /** Nothing came for two periods. */
  | { kind: 'stopped'; last: string }

export type Series = SeriesFields & {
  id: number
  /** Of its last payment: for its picture. */
  category?: number
  /** The first and the last payment. Missing: none came yet. */
  since?: string
  last?: { date: string; amount: number }
  /** A payment that should be here by now: the day it was due. */
  missing?: string
  change?: SeriesChange
  /** The day it ended. Its payments stay. */
  ended?: string
}

/** Something that is paid, or comes in, on a day of the month. Debts are here by themselves. */
export type Due = {
  key: string
  /** One of these two. */
  series?: number
  debt?: number
  name: string
  kind: SeriesKind
  category?: number
  account?: number
  date: string
  /** What is expected, without a sign. */
  amount: number
  /** The amount is another one each time. */
  about: boolean
  /** late: it should be here by now. skipped: people said that it does not come this time. */
  state: 'paid' | 'due' | 'late' | 'skipped'
  paid?: { date: string; amount: number }
  payday?: boolean
}

export const isOpen = ({ state }: Due) => state === 'due' || state === 'late'

/** What was paid in the month, and what is still expected. */
export function sumsOf(dues: Due[], kind: SeriesKind) {
  const own = dues.filter((due) => due.kind === kind)
  const paid = own.reduce((sum, { paid: done }) => sum + (done?.amount ?? 0), 0)
  const open = own.filter(isOpen).reduce((sum, due) => sum + due.amount, 0)
  return { paid, open, whole: paid + open }
}

/** When payments come and how much they are, as Moneta sees it. */
export type Pattern = Pick<SeriesFields, 'every' | 'next' | 'amount' | 'varies'>
export type Dated = { date: string; amount: number }

/** Payments that look recurring and belong to nothing yet. */
export type Suggestion = Pattern & {
  key: string
  name: string
  kind: SeriesKind
  category?: number
  account: number
  /** The oldest first. */
  payments: Dated[]
}

/** What Moneta knows about a payment that people call recurring. */
export type SeriesGuess = {
  /** Others like it, and itself, the oldest first. */
  payments: Dated[]
  /** Missing: there are too few of them to tell. */
  pattern?: Pattern
  /** The words that tell them apart from others: "“Northern Mobile”". */
  looksFor: string
}

/** What a new one is made of. */
export type NewSeries = SeriesFields & {
  /** How it is called in statements: a rule finds its payments by this. */
  words?: string
}

export type SeriesOverview = {
  /** "2026-03-05" */
  today: string
  /** The month that is shown, and all that can be. */
  month: string
  months: string[]
  dues: Due[]
  /** All of them, also those that are not due in this month. */
  series: Series[]
  suggestions: Suggestion[]
}

export type SeriesDetails = {
  today: string
  series: Series
  /** The newest first. */
  payments: Transaction[]
  rules: Rule[]
}

/** One dot for each time it should have come, the oldest first: how regular it is. */
export function periodsOf(dates: string[], every: Every, room = 12): { date: string; paid: boolean }[] {
  const sorted = dates.toSorted()
  const last = sorted.at(-1)
  if (!last) return []
  const periods: { date: string; paid: boolean }[] = []
  for (let i = 0; periods.length < room; i++) {
    const date = stepDate(last, every, -i)
    if (daysBetween(date, sorted[0]) > slackOf(every)) break
    periods.push({ date, paid: sorted.some((day) => Math.abs(daysBetween(date, day)) <= slackOf(every)) })
  }
  return periods.reverse()
}

/** The days of a month in weeks from Monday to Sunday; the places before and after it are empty. */
export function weeksOf(month: string): (string | undefined)[][] {
  const [year, number] = month.split('-').map(Number)
  const before = (new Date(Date.UTC(year, number - 1, 1)).getUTCDay() + 6) % 7
  const count = new Date(Date.UTC(year, number, 0)).getUTCDate()
  return Array.from({ length: Math.ceil((before + count) / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, i) => {
      const day = week * 7 + i - before + 1
      return day >= 1 && day <= count ? `${month}-${String(day).padStart(2, '0')}` : undefined
    }),
  )
}
