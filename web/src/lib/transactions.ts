import type { TFunction } from 'i18next'

import { formatMoney } from '@/lib/format'
import type { TagLink } from '@/lib/tags'
import type { TaxChoice } from '@/lib/tax'

// What the page of transactions shows (docs/spec.md §5, §7.8). The page gets these as props; when the
// API of M3 exists, its generated types replace the ones here. The server filters and adds up.

/** How many payments come at once. */
export const PAGE_SIZE = 100

/** An own account, or one that Moneta does not know. */
export type TransferTarget = number | 'outside'

export type Transfer = {
  /** The account on the other side. */
  with: TransferTarget
  /** The payment there. Missing: its statement is not here yet, or never comes. */
  other?: number
}

/** It pays a debt back: what is not interest makes the debt smaller. */
export type DebtLink = { id: number; interest: number }

export type Transaction = {
  id: number
  account: number
  /** The day the bank booked it: "2026-03-05". */
  date: string
  /** When it was paid, if the statement says so: "2026-03-05T10:00:00Z". */
  time?: string
  who?: string
  description?: string
  reference?: string
  /** Cents; negative is money out. */
  amount: number
  fee?: number
  category?: number
  /** It went to or came from another own account, so it is neither spending nor income and has no category. */
  transfer?: Transfer
  /** It is a payment of a debt, so it has no category either. It does count as spent: the money is gone. */
  debt?: DebtLink
  /** It is one of a recurring payment. That says nothing about its category: it has both. */
  series?: number
  seriesBy?: { source: 'manual' } | { source: 'rule'; id: number; rule: string }
  /** Moneta added this side of a transfer itself: its account has no statements. */
  mirror?: boolean
  /** People wrote it down themselves: it was paid in cash. They can change everything about it. */
  own?: boolean
  /**
   * It is the difference that a count of the cash found, and this is what was counted. It changes by itself when a
   * payment from before the count comes later.
   */
  counted?: number
  /** Who chose the category or the transfer. "match": Moneta saw that two payments belong together. */
  by?: { source: 'manual' } | { source: 'match' } | { source: 'rule'; id: number; rule: string }
  /** What else it is about. They change nothing about the category, and a transfer can have them too. */
  tags?: TagLink[]
  /** What it is for the tax refund, by its category or by hand. Missing: Moneta does not know. */
  tax?: TaxChoice
  note?: string
  /** The statement it came with. */
  file?: string
  /** The line of the statement: names of columns and what they hold. */
  raw?: [name: string, value: string][]
}

export type TransactionFields = Pick<Transaction, 'category' | 'note'> & {
  /** All of them. Those that a rule put there and that stay are still from the rule. */
  tags?: number[]
}

export const DIRECTIONS = ['out', 'in'] as const
/** Transfers are neither money in nor money out. What pays back a debt is money out, and can be looked for alone. */
export const KINDS = [...DIRECTIONS, 'transfer', 'debt'] as const

/** What the list shows. It is the search part of the address, so a list can be opened again. */
export type Filters = {
  /** "2026-03", or a whole year "2026". Without it the newest month that has payments. */
  month?: string
  /** Only payments of these accounts. Never empty. */
  account?: number[]
  category?: number | 'none'
  kind?: (typeof KINDS)[number]
  /** Only payments that were sorted by this rule. The page of rules links here. */
  rule?: number
  /** Only payments of this debt. The pages of debts link here. */
  debt?: number
  /** Only those of this recurring payment. Its page links here. */
  series?: number
  tag?: number
  /** Cents: the smallest and the largest size, whether money came in or went out. */
  amountFrom?: number
  amountTo?: number
  search?: string
}

/**
 * A part of the money that was spent, or will be. Without `category` it has none yet; "debts" is what pays back debts.
 * "savings" is only in what is still to come: what went to savings already is not spent.
 */
export type Part = { category?: number | 'debts' | 'savings'; amount: number; inside?: Part[] }

export type MonthSummary = {
  income: number
  /** Positive. */
  spent: number
  /** How many payments have no category yet, in or out. */
  unsorted: number
  /** Top categories only, the largest first. Amounts are positive. */
  parts: Part[]
}

/** What the ring of a month says: what was spent, and how much of the income is left. */
export function monthInWords({ income, spent }: MonthSummary, t: TFunction, language: string) {
  const left = income - spent
  const money = (cents: number) => formatMoney(cents, language)
  return {
    whole: income,
    title: t('summary.spent'),
    amount: spent,
    note:
      income === 0
        ? t('summary.nothingIn')
        : left < 0
          ? t('summary.over', { amount: money(-left) })
          : t('summary.left', { left: money(left), income: money(income) }),
    bad: income > 0 && left < 0,
    share: (percent: number) => t('summary.share', { percent }),
  }
}

/** Reads the search part of an address; what makes no sense is left out. */
export function readFilters(search: Record<string, unknown>): Filters {
  const id = (value: unknown) => (Number.isInteger(Number(value)) && Number(value) > 0 ? Number(value) : undefined)
  // One account is a number in the address, as in the links of Savings and Accounts; several are a list.
  const accounts = [...new Set([search.account].flat().flatMap((value) => id(value) ?? []))]
  const month = String(search.month ?? '')
  const text = String(search.search ?? '').trim()
  const filters: Filters = {
    month: month === 'all' || /^\d{4}(-(0[1-9]|1[0-2]))?$/.test(month) ? month : undefined,
    account: accounts.length ? accounts : undefined,
    category: search.category === 'none' ? 'none' : id(search.category),
    kind: KINDS.find((kind) => kind === search.kind),
    rule: id(search.rule),
    debt: id(search.debt),
    series: id(search.series),
    tag: id(search.tag),
    amountFrom: id(search.amountFrom), // whole cents above zero, as ids are
    amountTo: id(search.amountTo),
    search: text || undefined,
  }
  return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined))
}

/**
 * The filters as the router takes them. It puts quotes around a text that reads as a number, so a year goes as a
 * number and the address says `month=2025`. One account stands alone: `account=3`.
 */
export const toSearch = ({ month, account, ...filters }: Filters) => ({
  ...filters,
  ...(month && { month: month.length === 4 ? Number(month) : month }),
  ...(account && { account: account.length === 1 ? account[0] : account }),
})

/**
 * Two payments that may be one transfer. Several candidates: it is not clear which one it is. Moneta asks
 * only then, or when the texts say nothing about a transfer.
 */
export type PairCheck = { id: number; payment: Transaction; candidates: Transaction[] }

/** What became of the other side of a transfer. */
export type OtherSide = 'joined' | 'added' | 'waiting' | 'outside'

/** @param silent no statements of the account on the other side: what is there was added by Moneta. */
export function otherSide({ with: to, other }: Transfer, silent = false): OtherSide {
  if (to === 'outside') return 'outside'
  if (other === undefined) return 'waiting'
  return silent ? 'added' : 'joined'
}

/** What a payment is called. The bank gives no name to some, and cash needs none. */
export function paymentName({ who, description, own, counted, amount }: Transaction, t: TFunction): string {
  if (who || description) return who || description || ''
  if (counted !== undefined) return t('cash.counting')
  return own ? t(amount > 0 ? 'cash.received' : 'cash.nameless') : t('transactions.noName')
}

/** How many filters are on. The month is always there, so it does not count. */
export const countFilters = (filters: Filters) =>
  Object.entries(filters).filter(([name, value]) => name !== 'month' && value !== undefined).length

/** Payments of one day together, in the order they come. */
export function byDay(transactions: Transaction[]): { date: string; transactions: Transaction[] }[] {
  const days: { date: string; transactions: Transaction[] }[] = []
  for (const transaction of transactions) {
    if (days.at(-1)?.date !== transaction.date) days.push({ date: transaction.date, transactions: [] })
    days.at(-1)!.transactions.push(transaction)
  }
  return days
}

/** The month before or after: "2026-01" and -1 are "2025-12". */
export function moveMonth(month: string, by: number) {
  const [year, number] = month.split('-').map(Number)
  return new Date(Date.UTC(year, number - 1 + by, 1)).toISOString().slice(0, 7)
}

/** The parts that get a place of their own. Those without a category always do; `rest` is everything else. */
export function foldParts(parts: Part[], room: number): { shown: Part[]; rest: Part[] } {
  if (parts.length <= room + 1) return { shown: parts, rest: [] } // one alone needs no "everything else"
  const large = parts.filter((p) => p.category !== undefined).slice(0, parts.some((p) => p.category === undefined) ? room - 1 : room)
  const shown = parts.filter((p) => p.category === undefined || large.includes(p))
  return { shown, rest: parts.filter((p) => !shown.includes(p)) }
}

/** Where the parts are on a ring of 100. The whole ring is the money that came in, or that was spent if it is more. */
export function ringOf(amounts: number[], income: number): { at: number; size: number }[] {
  const spent = amounts.reduce((sum, a) => sum + a, 0)
  const whole = Math.max(income, spent, 1)
  let at = 0
  return amounts.map((amount) => {
    const arc = { at, size: (amount / whole) * 100 }
    at += arc.size
    return arc
  })
}
