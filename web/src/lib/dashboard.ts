import type { Debt, Progress } from '@/lib/debts'
import type { Forecast } from '@/lib/forecast'
import type { MonthSummary } from '@/lib/transactions'

// What the dashboard shows (docs/spec.md §6.2). The page gets this as props; when the API of M8 exists, its generated
// types replace the ones here.

/** Something that needs people. A press opens the place where they can do something about it. */
export type Attention =
  /** An account will not have enough money, or has not enough already. */
  | { kind: 'below'; account: number; from: string; low: { date: string; amount: number } }
  /** A recurring payment, or the one of a debt, that should be here by now. */
  | { kind: 'late'; name: string; date: string; series?: number; debt?: number }
  /** After an import the balance is not the one of the bank. */
  | { kind: 'balance'; account: number; difference: number }
  /** There is no new backup, or their folder is not there. */
  | { kind: 'backup'; problem: 'folder' | 'late' }
  /** The permission of a bank ends soon or has ended. */
  | { kind: 'bank_ends'; name: string; date: string }
  /** A bank could not be read. */
  | { kind: 'bank_failed'; name: string }
  /** The newest payment is from long ago: the numbers on the page are old. */
  | { kind: 'old'; since: string }
  | { kind: 'unsorted'; count: number }
  /** Payments that may be transfers between own accounts. */
  | { kind: 'transfers'; count: number }
  /** Cash that was taken out, when it is not clear whose wallet it went to. */
  | { kind: 'cash'; count: number }
  /** The number of a contract that no debt has. */
  | { kind: 'loan'; reference: string; lender: string }
  /** Recurring payments with another amount than before. */
  | { kind: 'price'; count: number }
  /** Recurring payments that did not come for long. */
  | { kind: 'stopped'; count: number }
  /** Two transfers that may be one move of savings. */
  | { kind: 'savings'; count: number }
  /** Payments that look recurring. */
  | { kind: 'recurring'; count: number }
  /** Rules that would do what people do by hand again and again. */
  | { kind: 'rules'; count: number }

const ORDER: Attention['kind'][] = [
  'below',
  'late',
  'balance',
  'backup',
  'bank_ends',
  'bank_failed',
  'old',
  'unsorted',
  'transfers',
  'cash',
  'loan',
  'price',
  'stopped',
  'savings',
  'recurring',
  'rules',
]

/** Money that is missing first, then numbers that are not right, and what only saves work last. */
export const byWeight = (items: Attention[]) => items.toSorted((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind))

export type DashboardData = {
  /** "2026-11-18" */
  today: string
  /** Without recurring payments nobody knows what is still to come: it is missing. */
  forecast?: Forecast
  /** The newest month that has payments. Missing: nothing was imported yet. */
  month?: string
  summary: MonthSummary
  attention: Attention[]
  debts: {
    list: Debt[]
    /** The month in which the last one ends with the saved plan. Missing: never. */
    free?: string
    /** What the plan pays each month. */
    monthly: number
    progress?: Progress
  }
  savings: { year: number; saved: number }
}
