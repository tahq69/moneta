import type { SeriesKind } from '@/lib/recurring'
import type { Part } from '@/lib/transactions'

// What the dashboard and the page that looks ahead show about the coming days (docs/spec.md §6.12, §7.7). The pages
// get these as props; when the API of M8 exists, its generated types replace the ones here. The server says what is
// expected and what is free until payday; the balance of a day is only added up here.

/** How many days people can look ahead. */
export const SPANS = [30, 60, 90] as const
export type Span = (typeof SPANS)[number]

/** Something that will come or go: a recurring payment, or a payment of a debt. */
export type ForecastEvent = {
  key: string
  /** One of these two. */
  series?: number
  debt?: number
  name: string
  kind: SeriesKind
  category?: number
  account: number
  /** For a move between own accounts: where it goes, when Moneta knows it. */
  to?: number
  /** One that should be here by now is expected today. */
  date: string
  /** The day it should have come. */
  late?: string
  /** Cents, without a sign. */
  amount: number
  /** The amount is another one each time. */
  about: boolean
  payday?: boolean
}

/** An account with money for every day. What is not counted is in no sum. */
export type ForecastAccount = { id: number; balance: number; counted: boolean }

export type Forecast = {
  /** "2026-11-18" */
  today: string
  /** The day of the next payday. Missing: nobody said which income it is, or there is none. */
  payday?: string
  /** The last day that the free money has to last: the one before the payday, or the last one of the month. */
  until: string
  /** What is in the counted accounts now. */
  start: number
  /** What is left of it after everything that is expected until that day. */
  free: number
  /** For as long as people can look ahead, by date. Only those of counted accounts. */
  events: ForecastEvent[]
  accounts: ForecastAccount[]
}

/** The day this many days later. */
export const addDays = (date: string, days: number) => new Date(Date.parse(date) + days * 864e5).toISOString().slice(0, 10)
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5)

/** What an event does to these accounts together. A move between two of them changes nothing. */
export function changeOf({ kind, account, to, amount }: ForecastEvent, accounts: Set<number>) {
  const here = accounts.has(account)
  if (kind === 'in') return here ? amount : 0
  return (here ? -amount : 0) + (kind === 'move' && to !== undefined && accounts.has(to) ? amount : 0)
}

/** What these accounts have at the end of today, of tomorrow and so on. */
export function balancesOf({ today, events, accounts }: Pick<Forecast, 'today' | 'events' | 'accounts'>, days: number, only?: number) {
  const own = accounts.filter((a) => (only === undefined ? a.counted : a.id === only))
  const ids = new Set(own.map((a) => a.id))
  let balance = own.reduce((sum, a) => sum + a.balance, 0)
  return Array.from({ length: days + 1 }, (_, i) => {
    const day = addDays(today, i)
    for (const event of events) if (event.date === day) balance += changeOf(event, ids)
    return balance
  })
}

/** The day with the least money, the first one when there are several. */
export function lowest(balances: number[]): { day: number; amount: number } {
  const amount = Math.min(...balances)
  return { day: balances.indexOf(amount), amount }
}

/** An account that will not have enough: since which day, and the least it will have. */
export type Short = { account: number; from: string; low: { date: string; amount: number } }

export function shortAccounts(forecast: Pick<Forecast, 'today' | 'events' | 'accounts'>, days: number): Short[] {
  return forecast.accounts.flatMap(({ id, counted }) => {
    const balances = balancesOf(forecast, days, id)
    const first = balances.findIndex((cents) => cents < 0)
    if (!counted || first < 0) return []
    const { day, amount } = lowest(balances)
    return [{ account: id, from: addDays(forecast.today, first), low: { date: addDays(forecast.today, day), amount } }]
  })
}

/** Which part of the ring an event belongs to. Undefined: it takes nothing away. */
export function partOfEvent(event: ForecastEvent, accounts: Set<number>, topOf: (category: number) => number): Part['category'] | 'none' {
  if (event.debt) return 'debts'
  if (event.kind === 'move') return changeOf(event, accounts) < 0 ? 'savings' : undefined
  if (event.kind === 'in') return undefined
  return event.category === undefined ? 'none' : topOf(event.category)
}

/**
 * Where the money goes that is not free: what is still expected until the payday, by category. The whole is what
 * is there now and what comes in before, so what is left of it is what is free.
 */
export function partsAhead({ until, start, events, accounts }: Forecast, topOf: (category: number) => number): { whole: number; parts: Part[] } {
  const counted = new Set(accounts.filter((a) => a.counted).map((a) => a.id))
  const sums = new Map<Part['category'], number>()
  let whole = start
  for (const event of events) {
    if (event.date > until) continue
    const part = partOfEvent(event, counted, topOf)
    const change = changeOf(event, counted)
    if (change > 0) whole += change
    if (part === undefined || change >= 0) continue
    const category = part === 'none' ? undefined : part
    sums.set(category, (sums.get(category) ?? 0) - change)
  }
  return { whole, parts: [...sums].map(([category, amount]) => ({ category, amount })).toSorted((a, b) => b.amount - a.amount) }
}
