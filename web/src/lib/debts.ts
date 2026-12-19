import type { TFunction } from 'i18next'

import type { TableSettings } from '@/lib/imports'
import type { Rule } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

// What the pages of debts show (docs/spec.md §6.7, §7.5). The pages get these as props; when the API of M6
// exists, its generated types replace the ones here. The server works out the plan and what is left.

export const DEBT_KINDS = ['loan', 'mortgage', 'card', 'leasing', 'personal', 'other'] as const
export type DebtKind = (typeof DEBT_KINDS)[number]

export type DebtFields = {
  name: string
  kind: DebtKind
  /** Empty: nobody said. */
  lender: string
  /** The number of the contract, as it stands in statements. Empty: there is none. */
  reference: string
  /** What was borrowed. */
  original?: number
  /** What was left to pay at the end of this day: "2026-03-05". Payments after it make it smaller. */
  balance: number
  asOf: string
  /** Hundredths of a percent a year: 12.9% is 1290. */
  rate: number
  /** The smallest payment of a month. */
  payment: number
  /** The day of the month it is due. */
  day: number
}

export type Debt = DebtFields & {
  id: number
  /** What is left to pay today. */
  left: number
  /** The day it was paid off. */
  closed?: string
  interest: { year: number; total: number }
  next?: { date: string; amount: number }
  /** The day of a payment that was due and is not here. */
  missing?: string
  /** The month of the last payment with the saved plan: "2028-10". Missing: the payments never pay it off. */
  free?: string
  /** The last month in the schedule of the lender. */
  lastInstalment?: string
}

// ---- Payments ----

/** A payment of a debt. What is not interest makes the debt smaller. */
export const DEBT_PARTS = ['principal', 'interest', 'both'] as const
export type DebtPart = (typeof DEBT_PARTS)[number]

/** A debt, or the one whose contract number stands in the payment. */
export type DebtTarget = number | 'reference'

export function partOf({ amount, debt }: Pick<Transaction, 'amount' | 'debt'>): DebtPart {
  if (!debt?.interest) return 'principal'
  return debt.interest >= Math.abs(amount) ? 'interest' : 'both'
}

/** What the debt costs in a month: a guess for a payment that does not say how much of it is interest. */
export const monthlyInterest = ({ left, rate }: Pick<Debt, 'left' | 'rate'>) => Math.round((left * rate) / 120_000)

/** What a payment of this debt usually is, until people say something else. */
export const usualPart = (debt?: Pick<Debt, 'rate'>): DebtPart => (debt?.rate === 0 ? 'principal' : 'both')

/** The debt never ends: its payment is not more than its interest. */
export const isEndless = (debt: Pick<Debt, 'left' | 'rate' | 'payment'>) =>
  debt.left > 0 && debt.payment <= monthlyInterest(debt)

/** The debt whose contract number stands in the text of a payment. */
export function debtInText<D extends Pick<Debt, 'reference'>>(debts: D[], { description = '', reference = '', who = '' }: Transaction) {
  const text = `${who} ${description} ${reference}`.toLowerCase()
  return debts.find((d) => d.reference && text.includes(d.reference.toLowerCase()))
}

/** How much of the debt is paid, in whole percent. Undefined when nobody said what was borrowed. */
export function paidShare({ original, left }: Pick<Debt, 'original' | 'left'>): number | undefined {
  if (!original) return undefined
  const share = ((original - left) / original) * 100
  // Only a debt that is gone is paid to 100%.
  return Math.min(left > 0 ? 99 : 100, Math.max(0, Math.round(share)))
}

/** The colour of a debt. It belongs to the debt, so it never changes with the order of a list. */
export const debtColor = (id: number) => `var(--series-${((id - 1) % 8) + 1})`

// ---- The plan ----

/** Who gets what is paid on top: the highest rate, the smallest debt, or one that people choose. */
export const STRATEGIES = ['rate', 'size', 'one'] as const
export type Strategy = (typeof STRATEGIES)[number]

export type Plan = {
  strategy: Strategy
  /** Cents a month on top of the usual payments. */
  extra: number
  /** For "one". */
  debt?: number
}
/** One more payment, only to see what it would do. */
export type Once = { month: string; amount: number }

/** What is owed at the end of a month, by debt, and what was paid in it. */
export type DebtMonth = {
  month: string
  left: Record<number, number>
  paid: number
  interest: number
  /** A plan: what went on top of the usual payments, by debt. */
  extra?: Record<number, number>
}

/** How the debts go down. Without `free` they never do. */
export type Course = {
  free?: string
  interest: number
  /** The interest by debt. */
  interestBy?: Record<number, number>
  months: DebtMonth[]
}

export type Payoff = {
  plan: Course
  /** Only the usual payments, nothing on top. */
  baseline: Course
  /** The same money on top, with each of the strategies. */
  strategies: Record<Strategy, Pick<Course, 'free' | 'interest'>>
}

/** Parts of the way: how much of what was owed when the plan was saved is paid. */
export type Step = { percent: 25 | 50 | 75 | 100; month?: string; done: boolean }

export type Progress = {
  /** The day the plan was saved. */
  since: string
  /** What the plan wanted to be owed at the end of each month, and what was. */
  months: { month: string; planned: number; actual: number }[]
  /** Interest since then. */
  interest: number
  /** How far ahead (or behind, negative) of the plan in days, when the plan says it. */
  days?: number
  steps: Step[]
}

export type UnknownLoan = { reference: string; lender: string; payments: number; last: string }

export type DebtsOverview = {
  /** "2026-03-05" */
  today: string
  debts: Debt[]
  /** The saved plan, and what it does. */
  plan: Plan
  payoff: Payoff
  /** The months since the plan was saved, up to now. */
  past: DebtMonth[]
  /** Missing while there is nothing to compare: the plan is new. */
  progress?: Progress
  /** Contract numbers in payments that no debt has. */
  unknown: UnknownLoan[]
}

export const sumOf = (left: Record<number, number>) => Object.values(left).reduce((sum, cents) => sum + cents, 0)

/** What money on top goes where: the debt that gets the most of it, and how much there is. */
type OnTop = { to?: number; amount: number }

/**
 * What the interest of a debt, or of all of them, is with the plan. `saved`: how much less than with only the usual
 * payments; missing when those would never pay it off.
 */
export type Cost = { interest: number; saved?: number }

/** Where the money of a debt that is paid off goes from the next month. */
export type Then =
  /** More on top for `to`: what was on top before, and what the finished debt freed. */
  | { kind: 'more'; to: number; amount: number; before: number; freed: number }
  /** Nothing was on top: `to` gets what the finished debt freed. */
  | { kind: 'freed'; to: number; amount: number }
  /** The same money on top goes to `to` now. */
  | { kind: 'moves'; to: number; amount: number }
  /** Nothing changes: what the finished debt freed stays with the family. */
  | { kind: 'kept' }

/** A plan in steps people can follow: what to pay, when a debt ends and where its money goes, when all is done. */
export type PlanStep =
  | { kind: 'start'; month: string; onTop: OnTop }
  /** Without `then` another debt ends in the same month and says it. */
  | { kind: 'done'; month: string; debt: number; cost?: Cost; then?: Then }
  /** `last`: with several debts, the one that ends last. */
  | { kind: 'free'; month: string; last?: { debt: number; cost?: Cost }; total: Cost }

const onTopOf = (month?: DebtMonth): OnTop => {
  const entries = Object.entries(month?.extra ?? {}).map(([id, cents]) => [Number(id), cents] as const)
  const most = entries.toSorted((a, b) => b[1] - a[1])[0]
  return { to: most?.[0], amount: entries.reduce((sum, [, cents]) => sum + cents, 0) }
}

const thenOf = (before: OnTop, next: OnTop): Then => {
  if (next.to === undefined || (next.to === before.to && next.amount === before.amount)) return { kind: 'kept' }
  const freed = next.amount - before.amount
  if (before.amount === 0) return { kind: 'freed', to: next.to, amount: next.amount }
  if (freed > 0) return { kind: 'more', to: next.to, amount: next.amount, before: before.amount, freed }
  return { kind: 'moves', to: next.to, amount: next.amount }
}

/**
 * The steps of a plan, compared with only the usual payments (`baseline`). `varies`: a lender's schedule makes the
 * payment change on its own.
 */
export function planSteps(course: Course, baseline: Course, debts: Pick<Debt, 'id' | 'left'>[]) {
  const { free, months } = course
  const steps: PlanStep[] = []
  if (!months.length) return { steps, varies: false }
  const first = months[0]
  let told = onTopOf(first)
  steps.push({ kind: 'start', month: first.month, onTop: told })

  const endsWithout = (id: number) => !!baseline.free || baseline.months.some(({ left }) => !left[id])
  const costOf = (id: number): Cost | undefined => {
    const interest = course.interestBy?.[id]
    if (interest === undefined) return undefined
    const without = baseline.interestBy?.[id]
    return endsWithout(id) && without !== undefined ? { interest, saved: Math.max(0, without - interest) } : { interest }
  }

  const before = (i: number) => (i === 0 ? Object.fromEntries(debts.map((d) => [d.id, d.left])) : months[i - 1].left)
  const ends = (i: number) => debts.filter((d) => (before(i)[d.id] ?? 0) > 0 && !months[i].left[d.id])
  let varies = false
  let last: { debt: number; cost?: Cost } | undefined
  months.forEach((m, i) => {
    if (i > 0 && m.paid !== months[i - 1].paid && !ends(i).length && !ends(i - 1).length) varies = true
    const gone = ends(i)
    if (!gone.length) return
    if (m.month === free) {
      // Everything is paid back: the last one is said with the end, the others before it.
      if (debts.length > 1) last = { debt: gone.at(-1)!.id, cost: costOf(gone.at(-1)!.id) }
      for (const d of gone.slice(0, -1)) steps.push({ kind: 'done', month: m.month, debt: d.id, cost: costOf(d.id) })
      return
    }
    const then = thenOf(told, onTopOf(months[i + 1]))
    gone.forEach((d, j) => {
      steps.push({ kind: 'done', month: m.month, debt: d.id, cost: costOf(d.id), ...(j === gone.length - 1 && { then }) })
    })
    if (then.kind !== 'kept') told = { to: then.to, amount: then.amount }
  })
  if (free) {
    const total: Cost = baseline.free ? { interest: course.interest, saved: Math.max(0, baseline.interest - course.interest) } : { interest: course.interest }
    steps.push({ kind: 'free', month: free, ...(last && { last }), total })
  }
  return { steps, varies }
}

/** "2026-11" to "2027-02" are 3. */
export function monthsBetween(from: string, to: string) {
  const count = (month: string) => Number(month.slice(0, 4)) * 12 + Number(month.slice(5, 7))
  return count(to) - count(from)
}

/** "5 months", "2 years", "10 years 4 months": more than two years are hard to imagine in months. */
export function timeName(months: number, t: TFunction) {
  if (months < 24) return t('debts.months', { count: months })
  const rest = months % 12
  return [t('debts.years', { count: Math.floor(months / 12) }), rest > 0 && t('debts.months', { count: rest })].filter(Boolean).join(' ')
}

/** What a plan saves against another one. Undefined when one of them never ends. */
export function savedBy(plan: Pick<Course, 'free' | 'interest'>, other: Pick<Course, 'free' | 'interest'>) {
  if (!plan.free || !other.free) return undefined
  return { months: monthsBetween(plan.free, other.free), interest: other.interest - plan.interest }
}

/** Under this difference people are simply on plan. */
const CLOSE = 5_00

/** Positive is ahead: less is owed than planned. 0 when it is next to nothing. */
export function aheadOf({ months }: Pick<Progress, 'months'>) {
  const last = months.at(-1)
  const ahead = last ? last.planned - last.actual : 0
  return Math.abs(ahead) < CLOSE ? 0 : ahead
}

export type DebtYear = { year: string; paid: number; interest: number; left: number; other?: number }

/** The months of a plan by year, with what would be left at the end of each year in another one. */
export function yearsOf(months: DebtMonth[], other: DebtMonth[] = []): DebtYear[] {
  const years = new Map<string, DebtYear>()
  const add = (year: string) => {
    if (!years.has(year)) years.set(year, { year, paid: 0, interest: 0, left: 0 })
    return years.get(year)!
  }
  for (const { month, paid, interest, left } of months) {
    const year = add(month.slice(0, 4))
    year.paid += paid
    year.interest += interest
    year.left = sumOf(left)
  }
  if (other.length) for (const year of years.values()) year.other = 0
  for (const { month, left } of other) add(month.slice(0, 4)).other = sumOf(left)
  return [...years.values()].toSorted((a, b) => a.year.localeCompare(b.year))
}

// ---- The schedule of the lender ----

/** done: paid. part: not all of it came. late: paid, but after its day. missing: its day is over. next: the coming one. */
export type InstalmentState = 'done' | 'part' | 'late' | 'missing' | 'next' | 'later'

export type InstalmentFields = { date: string; principal: number; interest: number; fee: number }
export type Instalment = InstalmentFields & {
  id: number
  /** What is owed after it. */
  left: number
  state: InstalmentState
  /** What came for it, and when. */
  paid?: { date: string; amount: number }
}
export const totalOf = ({ principal, interest, fee }: InstalmentFields) => principal + interest + fee

/** What the schedule of the lender leaves at the end of these months. Undefined when there is no schedule. */
export function scheduleMonths(schedule: (InstalmentFields & { left: number })[], months: string[], id: number) {
  if (!schedule.length) return undefined
  let left = schedule[0].left + schedule[0].principal
  return months.map((month): DebtMonth => {
    const rows = schedule.filter((row) => row.date.startsWith(month))
    // A month without an instalment leaves the debt as it is.
    left = rows.at(-1)?.left ?? left
    const sum = (amount: (row: InstalmentFields) => number) => rows.reduce((all, row) => all + amount(row), 0)
    return { month, left: { [id]: left }, paid: sum(totalOf), interest: sum((row) => row.interest) }
  })
}

/** A payment, and the instalment it was for. Without one it was an extra payment. */
export type DebtPayment = { transaction: Transaction; due?: string; extra?: boolean }

export type DebtDetails = {
  debt: Debt
  /** By date. Empty: there is no schedule. */
  schedule: Instalment[]
  /** The newest first. */
  payments: DebtPayment[]
  /** What was left of it at the end of the months since the first payment, up to now. Other debts are not in it. */
  past: DebtMonth[]
  /** What will be left of it with the saved plan, up to its last month. */
  course: Course
  rules: Rule[]
}

/** What a column of a schedule holds. */
export const SCHEDULE_ROLES = ['ignore', 'date', 'left', 'principal', 'interest', 'fee', 'total'] as const
export type ScheduleRole = (typeof SCHEDULE_ROLES)[number]

export type ScheduleSettings = TableSettings<ScheduleRole>
export type ScheduleLine = Partial<InstalmentFields> & {
  /** The line in the file, from 1. */
  line: number
  status: 'good' | 'problem'
  left?: number
  /** Why it cannot be read, and the column that is to blame. */
  problem?: string
  column?: number
}
/** What a file with a schedule means. */
export type ScheduleReading = {
  fileName: string
  settings: ScheduleSettings
  /** The first lines of the file, split into cells. */
  cells: string[][]
  lines: ScheduleLine[]
  /** What the debt gets from it. Missing while nothing can be read. */
  terms?: Pick<DebtFields, 'balance' | 'rate' | 'payment' | 'day'> & { last: string }
}

/** What a schedule still lacks before it can be read: a date, and what the debt gets. */
export function missingScheduleRoles(columns: ScheduleRole[]): ('date' | 'principal')[] {
  const has = (role: ScheduleRole) => columns.includes(role)
  return [
    ...(has('date') ? [] : (['date'] as const)),
    ...(has('principal') || has('left') || (has('total') && has('interest')) ? [] : (['principal'] as const)),
  ]
}
