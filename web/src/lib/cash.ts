import type { Account, AccountFields, Person } from '@/lib/accounts'
import type { Category } from '@/lib/categories'
import type { Done } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

// Cash that people write down themselves (docs/spec.md §5.5). The pages get these as props; when the API of M3 and M5
// exists, its generated types replace the ones here.

/** A payment in cash, as people write it down. */
export type CashFields = {
  account: number
  /** "2026-03-05" */
  date: string
  /** Cents; negative is money out. */
  amount: number
  category?: number
  who?: string
}

/** What really is in the wallet. The difference becomes a line of its own. */
export type CashCount = {
  account: number
  date: string
  /** Cents, never negative. */
  amount: number
  /** Of the difference. Missing: it came from an own account, and that statement is not here yet. */
  category?: number
}

type Undoable = Pick<Done, 'undo'>

/** What every page can do that shows cash. */
export type CashActions = {
  onSaveCash: (fields: CashFields, old?: Transaction) => Promise<Undoable>
  /** A payment in cash, or the line of a count. */
  onDeleteCash: (transaction: Transaction) => Promise<Undoable>
  /** Missing: counting comes with withdrawals (M5), and the pages offer no count. */
  onCountCash?: (count: CashCount) => Promise<Undoable>
  /** For a family without a place for its cash. */
  onSaveAccount: (fields: AccountFields) => Promise<Account>
}

export type CashTools = CashActions & {
  /** "2026-11-30" */
  today: string
  categories: Category[]
  /** Ids of the last used categories, the newest first. */
  recent: number[]
  /** The categories that a count takes by itself: for money that is missing, and for money that came from somewhere. */
  notRecorded: { out?: number; in?: number }
}

/** Where cash is, the own one first. */
export function walletsOf(accounts: Account[], people: Person[]): Account[] {
  const you = people.find((p) => p.you)?.id
  return accounts
    .filter((a) => a.type === 'cash' && !a.archived)
    .toSorted((a, b) => Number(b.owner === you) - Number(a.owner === you))
}

/**
 * What a payment does to its wallet. One from before the last count changes nothing: the count said what was there.
 * "part": it explains some of what was missing then.
 * @param old what the payment was before it was changed.
 */
export function effectOf(wallet: Account, { date, amount }: Pick<CashFields, 'date' | 'amount'>, old?: Transaction) {
  const { counted, balance } = wallet
  const isBefore = (day: string) => !!counted && day <= counted.date
  if (isBefore(date)) {
    const missing = -counted!.difference
    return { kind: !old && amount < 0 && -amount <= missing ? ('part' as const) : ('before' as const), left: balance }
  }
  const was = old && old.account === wallet.id && !isBefore(old.date) ? old.amount : 0
  return { kind: 'after' as const, left: balance - was + amount }
}
