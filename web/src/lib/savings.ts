import { type Account, groupOf } from '@/lib/accounts'
import type { TransferTarget } from '@/lib/transactions'

// How money moves between own accounts and what the page of savings shows (docs/spec.md §6.8, §7.2–7.4). The
// page gets these as props; when the API of M5 exists, its generated types replace the ones here.

/** What a transfer means for the savings: only "in" and "out" are counted. */
export type TransferKind = 'plain' | 'in' | 'out' | 'between'

const isPot = (account?: Pick<Account, 'type'>) => !!account && groupOf(account.type) === 'savings'

/** An account Moneta does not know is undefined: it is never a savings account. */
export function transferKind(from?: Pick<Account, 'type'>, to?: Pick<Account, 'type'>): TransferKind {
  if (isPot(from)) return isPot(to) ? 'between' : 'out'
  return isPot(to) ? 'in' : 'plain'
}

/** A transfer that touches a savings account. */
export type Move = {
  id: number
  date: string
  /** Cents, always positive. */
  amount: number
  from: TransferTarget
  to: TransferTarget
  /** It went through this account on the way: two transfers that are one move. */
  through?: number
  /** False: people do not want it in the sums. */
  counted: boolean
}

/** Money that left one savings account and soon came to another: maybe it is one move. */
export type ChainHint = { id: number; out: Move; in: Move }

export type SavingsYear = {
  year: number
  /** All years with moves, in any order. */
  years: number[]
  /** The newest first. */
  moves: Move[]
  /** What came in to the household, January first. */
  income: number[]
  hints: ChainHint[]
}

export const savingsAccounts = (accounts: Account[]) => accounts.filter((a) => isPot(a) && !a.archived)

/** A move as it looks from some savings accounts: money that comes from or goes to other savings is "moved". */
export type Side = 'in' | 'out' | 'movedIn' | 'movedOut' | 'between'

/** @param all every savings account. @param view those the page is about. Undefined: it has nothing to do with them. */
export function sideOf({ from, to }: Pick<Move, 'from' | 'to'>, all: Set<TransferTarget>, view: Set<TransferTarget>): Side | undefined {
  if (view.has(from) && view.has(to)) return 'between'
  if (view.has(to)) return all.has(from) ? 'movedIn' : 'in'
  if (view.has(from)) return all.has(to) ? 'movedOut' : 'out'
  return undefined
}

export type Sums = Record<Exclude<Side, 'between'>, number>

export function sumsOf(moves: Move[], all: Set<TransferTarget>, view: Set<TransferTarget>): Sums {
  const sums: Sums = { in: 0, out: 0, movedIn: 0, movedOut: 0 }
  for (const move of moves) {
    const side = sideOf(move, all, view)
    if (side && side !== 'between' && move.counted) sums[side] += move.amount
  }
  return sums
}

/** The twelve months of a year, January first. */
export const monthsOf = (moves: Move[], all: Set<TransferTarget>, view: Set<TransferTarget>): Sums[] =>
  Array.from({ length: 12 }, (_, i) => sumsOf(moves.filter((m) => Number(m.date.slice(5, 7)) === i + 1), all, view))

/** How much of the income was saved, in whole percent. Undefined when there is nothing to say. */
export function shareSaved({ in: paid, out }: Pick<Sums, 'in' | 'out'>, income: number): number | undefined {
  return income > 0 && paid > out ? Math.round(((paid - out) / income) * 100) : undefined
}

/** The next round amount in cents, for the line at the top of a chart: "€600" and not "€540". */
export function roundUp(cents: number): number {
  if (cents <= 0) return 0
  const tens = 10 ** Math.floor(Math.log10(cents))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((step) => step * tens).find((value) => value >= cents)!
}
