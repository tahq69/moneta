import type { CashCount } from '@/lib/cash'
import type { Transaction } from '@/lib/transactions'

import { category, transactions } from './fakeTransactions'

// What the server does with counted cash (docs/spec.md §7.12), and what the family paid in cash.

/** `base`: what was in the wallet before the first payment that is in Moneta. */
export type FakeCount = CashCount & { id: number; base: number }

/** The newest first; on one day what was added last comes first. */
export const sortByDay = (list: Transaction[]) => list.toSorted((a, b) => b.date.localeCompare(a.date))

/**
 * The line of a count is the difference between what was counted and what is written down until that day. A payment or
 * a statement that comes later makes it smaller or larger, and one that explains everything takes it away.
 */
export function settle(list: Transaction[], counts: FakeCount[]): Transaction[] {
  return counts
    .toSorted((a, b) => a.date.localeCompare(b.date))
    .reduce((all, { id, account, date, amount: counted, base, category: chosen }) => {
      const old = all.find((x) => x.id === id)
      const others = all.filter((x) => x.id !== id)
      const before = others.filter((x) => x.account === account && x.date <= date)
      const amount = counted - before.reduce((sum, x) => sum + x.amount - (x.fee ?? 0), base)
      if (amount === 0) return others
      const own = old && old.amount < 0 === amount < 0 ? old.category : chosen
      const line: Transaction = { id, tags: old?.tags, note: old?.note, account, date, amount, counted, by: { source: 'manual' } }
      // More than Moneta knew of, and nobody said that it was earned: it came from an own account.
      if (amount > 0 && own === undefined) return sortByDay([{ ...line, transfer: { with: 'outside' } }, ...others])
      return sortByDay([{ ...line, category: own ?? category('Cash, not recorded') }, ...others])
    }, list)
}

const cash = (id: number, day: string, amount: number, name: string, who?: string): Transaction => ({
  id,
  account: 5,
  date: `2026-11-${day}`,
  who,
  amount,
  category: category(name),
  by: { source: 'manual' },
  own: true,
})

/** What Jānis paid from the wallet this month, and wrote down in the evening. */
export const cashPayments: Transaction[] = [
  cash(9001, '30', -6_40, 'Cafes and restaurants', 'Coffee to go'),
  cash(9002, '28', -18_50, 'Groceries', 'Market'),
  cash(9003, '28', -5_00, 'Children'),
  cash(9004, '21', 20_00, 'Other income', 'Sold an old chair'),
  cash(9005, '14', -12_00, 'Gifts', 'Flowers'),
]
export const withCash = sortByDay([...cashPayments, ...transactions])
