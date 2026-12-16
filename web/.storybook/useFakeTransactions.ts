import { useState } from 'react'

import type { Category, CategoryFields } from '@/lib/categories'
import {
  type Filters,
  type MonthSummary,
  PAGE_SIZE,
  type PairCheck,
  type Part,
  type Transaction,
  type TransactionFields,
  type TransferTarget,
} from '@/lib/transactions'

import { categories as someCategories, category, transactions as someTransactions } from './fakeTransactions'
import { checksOf, link, otherSides, unlink } from './fakeTransfers'

type Options = {
  transactions?: Transaction[]
  /** Payments from before: only those of one recurring payment are ever listed. */
  older?: Transaction[]
  categories?: Category[]
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const total = (list: Transaction[]) => list.reduce((sum, x) => sum + x.amount - (x.fee ?? 0), 0)

/** What the server would say about a month. */
export function summarize(all: Transaction[], categories: Category[]): MonthSummary {
  const list = all.filter((x) => !x.transfer)
  const find = (id?: number) => categories.find((c) => c.id === id)
  const topOf = (x: Transaction) => (x.debt ? ('debts' as const) : (find(x.category)?.parent ?? x.category))
  const kindOf = (x: Transaction) => (x.debt ? 'spending' : (find(x.category)?.kind ?? (x.amount > 0 ? 'income' : 'spending')))
  const spending = list.filter((x) => kindOf(x) === 'spending')
  const partsBy = (rows: Transaction[], idOf: (x: Transaction) => Part['category']): Part[] =>
    [...new Set(rows.map(idOf))]
      .map((id) => ({ category: id, amount: -total(rows.filter((x) => idOf(x) === id)) }))
      .filter((part) => part.amount > 0)
      .sort((a, b) => b.amount - a.amount)
  return {
    income: total(list.filter((x) => kindOf(x) === 'income')),
    spent: -total(spending),
    unsorted: list.filter((x) => x.category === undefined && !x.debt).length,
    parts: partsBy(spending, topOf).map((part) => {
      const inside = partsBy(
        spending.filter((x) => !x.debt && topOf(x) === part.category && x.category !== part.category),
        (x) => x.category,
      )
      return inside.length ? { ...part, inside } : part
    }),
  }
}

/** Payments, categories and their actions, on lists that live as long as the story. Stands in for the server. */
export function useFakeTransactions({ transactions: some = someTransactions, older: before = [], categories: cats = someCategories, refuse }: Options) {
  const [transactions, setTransactions] = useState(some)
  const [older, setOlder] = useState(before)
  const [plain, setCategories] = useState(cats)
  const [recent, setRecent] = useState(() => ['Groceries', 'Fuel', 'Cafes and restaurants'].map(category))
  const [loaded, setLoaded] = useState({ list: '', pages: 1 })
  // Pairs that people said are no transfers.
  const [answered, setAnswered] = useState<number[]>([])

  const categories = plain.map((c) => ({ ...c, payments: transactions.filter((x) => x.category === c.id).length }))
  const parentOf = (id: number) => plain.find((c) => c.id === id)?.parent

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }

  function read(filters: Filters) {
    const all = filters.series ? [...transactions, ...older].toSorted((a, b) => b.date.localeCompare(a.date)) : transactions
    const months = [...new Set(all.map((x) => x.date.slice(0, 7)))].sort()
    const month = filters.month ?? months.at(-1) ?? 'all'
    const inMonth = all.filter((x) => month === 'all' || x.date.startsWith(month))
    const words = filters.search?.toLowerCase()
    const hasCategory = ({ category: own, transfer, debt }: Transaction) =>
      filters.category === 'none'
        ? own === undefined && !transfer && !debt
        : own !== undefined && (own === filters.category || parentOf(own) === filters.category)
    // Without an account a transfer is one line: the side the money left. A line Moneta added shows only there.
    const isKind = ({ amount, transfer, debt }: Transaction) =>
      filters.kind === 'debt' ? !!debt : filters.kind === (transfer ? 'transfer' : amount > 0 ? 'in' : 'out')
    const isDouble = ({ amount, mirror, transfer }: Transaction) => mirror || (amount > 0 && transfer?.other)
    const fits = inMonth.filter(
      (x) =>
        (filters.account ? x.account === filters.account : !isDouble(x)) &&
        (!filters.kind || isKind(x)) &&
        (!filters.debt || x.debt?.id === filters.debt) &&
        (!filters.series || x.series === filters.series) &&
        (!filters.rule || (x.by?.source === 'rule' && x.by.id === filters.rule)) &&
        (filters.category === undefined || hasCategory(x)) &&
        (!words || [x.who, x.description, x.note, x.reference].some((text) => text?.toLowerCase().includes(words))),
    )
    const list = JSON.stringify(filters)
    const pages = loaded.list === list ? loaded.pages : 1
    return {
      data: {
        transactions: fits.slice(0, pages * PAGE_SIZE),
        count: fits.length,
        sum: total(filters.account ? fits : fits.filter((x) => !x.transfer)),
        month,
        months,
        summary: summarize(inMonth, plain),
        categories,
        recent,
        checks: checksOf(inMonth, answered),
      },
      onMore: async () => {
        await soon()
        setLoaded({ list, pages: pages + 1 })
      },
    }
  }

  async function save({ id }: Transaction, fields: Partial<TransactionFields>) {
    await answer()
    setTransactions((list) =>
      list.map((x) => {
        if (x.id !== id) return x
        const changed = { ...x, ...fields }
        if (changed.category === x.category) return changed
        return { ...changed, by: changed.category === undefined ? undefined : { source: 'manual' as const } }
      }),
    )
    const used = fields.category
    if (used !== undefined) setRecent((list) => [used, ...list.filter((x) => x !== used)].slice(0, 4))
  }

  /** Puts a changed list in place, with a way back. */
  async function put(change: (list: Transaction[]) => Transaction[], check?: number) {
    await answer()
    setTransactions(change)
    if (check !== undefined) setAnswered((ids) => [...ids, check])
    return {
      undo: async () => {
        await soon()
        setTransactions(transactions)
        setAnswered(answered)
      },
    }
  }

  return {
    read,
    categories,
    recent,
    transactions,
    setTransactions,
    older,
    setOlder,
    put,
    actions: {
      onChoose: (transaction: Transaction, to?: number) => save(transaction, { category: to }),
      onSave: save,
      async onFindSides(payment: Transaction) {
        await soon()
        return otherSides(unlink(transactions, payment.id), payment)
      },
      onTransfer: ({ id }: Transaction, to: TransferTarget, other?: number) =>
        put((list) => link(list, id, to, { source: 'manual' }, other)),
      onNotTransfer: ({ id }: Transaction) => put((list) => unlink(list, id), id),
      onAnswer: ({ id, payment }: PairCheck, other?: Transaction) =>
        put((list) => (other ? link(list, payment.id, other.account, { source: 'manual' }, other.id) : list), id),
    },
    categoryActions: {
      async onSave(fields: CategoryFields, old?: Category) {
        await answer()
        const id = old?.id ?? Math.max(...plain.map((c) => c.id)) + 1
        setCategories((list) =>
          old
            ? list.map((c) => (c.id === id ? { ...c, ...fields } : c.parent === id ? { ...c, color: fields.color } : c))
            : [...list, { id, payments: 0, rules: 0, ...fields }],
        )
      },
      async onDelete({ id }: Category, to?: number) {
        await answer()
        setTransactions((list) => list.map((x) => (x.category === id ? { ...x, category: to } : x)))
        setCategories((list) => list.filter((c) => c.id !== id))
        setRecent((list) => list.filter((x) => x !== id))
      },
    },
  }
}
