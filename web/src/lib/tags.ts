import { plain } from '@/lib/categories'
import { moveMonth, type Part, type Transaction } from '@/lib/transactions'

// What the pages of tags show (docs/spec.md §6.13, §7.9). The pages get these as props; when the API of M11
// exists, its generated types replace the ones here. The server adds up the report.

export type TagFields = {
  name: string
  /** 1–8, a colour of the palette. */
  color: number
}
export type Tag = TagFields & {
  id: number
  /** Not offered any more. Its payments keep it, and its report stays. */
  archived?: boolean
  /** How many payments have it, and how many rules add it. */
  payments: number
  rules: number
}

/** A tag on a payment, and who put it there. */
export type TagLink = { id: number; by: { source: 'manual' } | { source: 'rule'; id: number; rule: string } }

export const TAG_COLORS = [1, 2, 3, 4, 5, 6, 7, 8]

export const tagColor = ({ color }: Pick<Tag, 'color'>) => `var(--series-${color})`

/** A new tag gets the colour that the fewest tags have. */
export function nextColor(tags: Pick<Tag, 'color'>[]) {
  const uses = (color: number) => tags.filter((tag) => tag.color === color).length
  return TAG_COLORS.toSorted((a, b) => uses(a) - uses(b) || a - b)[0]
}

const same = (name: string) => plain(name).replace(/\s+/g, ' ').trim()

/** The tag with this name. "vacation" and "Vacation " are one: nobody wants both. */
export const findTag = <T extends Pick<Tag, 'name'>>(tags: T[], name: string): T | undefined =>
  tags.find((tag) => same(tag.name) === same(name))

/** Those that fit what people type, by name. Archived ones come last, and only when they are looked for or chosen. */
export function tagsToOffer(tags: Tag[], query: string, chosen: number[], language: string): Tag[] {
  const words = plain(query).split(/\s+/).filter(Boolean)
  return tags
    .filter((tag) => words.every((word) => plain(tag.name).includes(word)))
    .filter((tag) => !tag.archived || words.length > 0 || chosen.includes(tag.id))
    .toSorted((a, b) => Number(!!a.archived) - Number(!!b.archived) || a.name.localeCompare(b.name, language))
}

/** Which of these payments have each tag: all of them, or only some. */
export function tagsOn(payments: Pick<Transaction, 'tags'>[]): { all: number[]; some: number[] } {
  const counts = new Map<number, number>()
  for (const { tags = [] } of payments) for (const { id } of tags) counts.set(id, (counts.get(id) ?? 0) + 1)
  const ids = [...counts.keys()]
  return {
    all: ids.filter((id) => counts.get(id) === payments.length),
    some: ids.filter((id) => counts.get(id)! < payments.length),
  }
}

// ---- What it cost ----

/** A tag with its sum: what was spent less what came back, and the days of its first and last payment. */
export type TagCost = Tag & { cost: number; from?: string; to?: string }

/** What a report is about. It is the search part of the address. */
export type ReportFilters = {
  /** Missing: the whole time. "2026" is a year, "2026-07-03..2026-07-16" the days in between, with both of them. */
  period?: string
  /** "2026-07": only this month of the period. */
  month?: string
  category?: number | 'debts' | 'none'
}

export type TagReport = {
  tag: Tag
  /** The years that have payments, the newest first. */
  years: number[]
  /** The days of the first and the last payment in the period. Missing: there are none. */
  from?: string
  to?: string
  /** Of the period or the chosen month, whatever category is chosen. Both are positive. */
  spent: number
  back: number
  /** How many payments that is. */
  count: number
  parts: Part[]
  /** Every month from the first payment to the last, also those without any. Of the chosen category. */
  months: { month: string; amount: number }[]
  /** What fits everything that is chosen, the newest first. Transfers are there too, but they are not counted. */
  payments: Transaction[]
}

export const yearOf = (period?: string) => (period && /^\d{4}$/.test(period) ? Number(period) : undefined)

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/

/** The first and the last day of a period; undefined for the whole time. */
export function daysOf(period?: string): { from: string; to: string } | undefined {
  if (yearOf(period)) return { from: `${period}-01-01`, to: `${period}-12-31` }
  const [from, to, more] = (period ?? '').split('..')
  return DAY.test(from) && DAY.test(to ?? '') && more === undefined && from <= to ? { from, to } : undefined
}

/** The days in between, whichever was chosen first. */
export const periodOf = (a: string, b: string) => (a <= b ? `${a}..${b}` : `${b}..${a}`)

/** Reads the search part of an address; what makes no sense is left out. */
export function readReportFilters(search: Record<string, unknown>): ReportFilters {
  const period = String(search.period ?? '')
  const month = String(search.month ?? '')
  const { category } = search
  const id = Number(category)
  const filters: ReportFilters = {
    period: daysOf(period) ? period : undefined,
    month: /^\d{4}-(0[1-9]|1[0-2])$/.test(month) ? month : undefined,
    category: category === 'debts' || category === 'none' ? category : Number.isInteger(id) && id > 0 ? id : undefined,
  }
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined))
}

/** All months from one day to another, with both of them. */
export function monthsBetween(from: string, to: string): string[] {
  const months = [from.slice(0, 7)]
  while (months.at(-1)! < to.slice(0, 7)) months.push(moveMonth(months.at(-1)!, 1))
  return months
}
