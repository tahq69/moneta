import type { Account, AccountFields } from '@/lib/accounts'
import type { CashCount, CashFields, CashTools } from '@/lib/cash'
import type { Transaction } from '@/lib/transactions'

import { sortByDay } from './fakeCash'
import { category } from './fakeTransactions'
import { link, unlink } from './fakeTransfers'
import type { useFakeTransactions } from './useFakeTransactions'

type Options = {
  accounts: Account[]
  payments: ReturnType<typeof useFakeTransactions>
  today: string
  saveAccount: (fields: AccountFields) => Promise<Account>
}

const sumOn = (list: Transaction[], account: number) =>
  list.reduce((sum, x) => (x.account === account ? sum + x.amount - (x.fee ?? 0) : sum), 0)

/** Cash of the family: wallets with their balances, payments written down, counts. Stands in for the server. */
export function useFakeCash({ accounts: plain, payments, today, saveAccount }: Options) {
  const { transactions, counts, answered, first, put } = payments

  /** The wallets follow their payments. The other accounts keep the balance of their story. */
  const accounts = plain.map((account): Account => {
    if (account.type !== 'cash') return account
    const { id } = account
    const last = counts.filter((c) => c.account === id).sort((a, b) => b.date.localeCompare(a.date))[0]
    return {
      ...account,
      balance: account.balance + sumOn(transactions, id) - sumOn(first, id),
      hasPayments: account.hasPayments || transactions.some((x) => x.account === id),
      counted: last && { date: last.date, difference: transactions.find((x) => x.id === last.id)?.amount ?? 0 },
    }
  })
  const nextId = () => Math.max(9100, ...transactions.map((x) => x.id)) + 1

  const tools: Omit<CashTools, 'categories' | 'recent'> = {
    today,
    notRecorded: { out: category('Cash, not recorded'), in: category('Other income') },
    onSaveAccount: saveAccount,
    onSaveCash: (fields: CashFields, old?: Transaction) => {
      const by: Transaction['by'] = fields.category === undefined ? undefined : { source: 'manual' }
      const saved: Transaction = { ...old, id: old?.id ?? nextId(), ...fields, by, own: true }
      return put((list) => sortByDay([saved, ...list.filter((x) => x.id !== saved.id)]))
    },
    onDeleteCash: ({ id }: Transaction) =>
      put(
        (list) => unlink(list, id).filter((x) => x.id !== id),
        undefined,
        (list) => list.filter((c) => c.id !== id),
      ),
    onCountCash: (count: CashCount) => {
      // A second count on the same day takes the place of the first.
      const same = counts.find((c) => c.account === count.account && c.date === count.date)
      const now = accounts.find((a) => a.id === count.account)!.balance
      const id = same?.id ?? nextId()
      const base = now - sumOn(transactions, count.account)
      return put(
        (list) => list.filter((x) => x.id !== id),
        undefined,
        (list) => [...list.filter((c) => c.id !== id), { ...count, id, base }],
      )
    },
  }

  return {
    accounts,
    tools,
    /** Cash that was taken out since a wallet is followed, and nobody said where it went. */
    withdrawals: (month: string) =>
      transactions.filter(
        (x) =>
          x.category === category('Cash withdrawals') &&
          !answered.includes(x.id) &&
          (month === 'all' || x.date.startsWith(month)) &&
          accounts.some((a) => a.type === 'cash' && !a.archived && (!a.since || a.since <= x.date)),
      ),
    onWithdrawal: ({ id }: Transaction, wallet?: number) =>
      put((list) => (wallet ? link(list, id, wallet, { source: 'manual' }, undefined, true) : list), id),
  }
}
