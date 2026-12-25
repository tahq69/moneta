import { useState } from 'react'

import { type Category, type CategoryFields, moveCategory } from '@/lib/categories'
import type { TagLink } from '@/lib/tags'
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
import { type FakeCount, settle } from './fakeCash'
import { checksOf, link, otherSides, unlink } from './fakeTransfers'

type Options = {
  transactions?: Transaction[]
  /** Payments from before: only those of one recurring payment are ever listed. */
  older?: Transaction[]
  /** Payments from before that have tags: only those of one tag are ever listed. */
  tagged?: Transaction[]
  categories?: Category[]
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const total = (list: Transaction[]) => list.reduce((sum, x) => sum + x.amount - (x.fee ?? 0), 0)
/** Of a transfer only the fee is spent. */
const totalSpent = (list: Transaction[], joins: (x: Transaction) => boolean) => total(list.map((x) => (joins(x) ? { ...x, amount: 0 } : x)))

/** Tags that were taken off by hand: no rule adds them again. Only the server needs to know. */
type Remembered = Transaction & { untagged?: number[] }

/** The payment gets these tags from a rule, unless it has them or people took them off. */
export function addTags(x: Transaction, ids: number[], by: TagLink['by']): Transaction {
  const { untagged = [] }: Remembered = x
  const news = ids.filter((id) => !x.tags?.some((tag) => tag.id === id) && !untagged.includes(id))
  return news.length ? { ...x, tags: [...(x.tags ?? []), ...news.map((id) => ({ id, by }))] } : x
}
/** People chose exactly these tags. */
export function setTags(x: Transaction, ids: number[]): Transaction {
  const had = x.tags ?? []
  const gone = had.map((tag) => tag.id).filter((id) => !ids.includes(id))
  const untagged = [...new Set([...((x as Remembered).untagged ?? []), ...gone])].filter((id) => !ids.includes(id))
  const tags = ids.map((id): TagLink => had.find((tag) => tag.id === id) ?? { id, by: { source: 'manual' } })
  const next: Remembered = { ...x, tags: tags.length ? tags : undefined, untagged: untagged.length ? untagged : undefined }
  return next
}

/** What the server would say about a month. */
export function summarize(all: Transaction[], categories: Category[]): MonthSummary {
  const fees = categories.find((c) => c.names.en === 'Bank fees')?.id
  // The money of a transfer stays, but its fee is gone.
  const list = all.flatMap((x) => (!x.transfer ? [x] : x.fee && fees ? [{ ...x, transfer: undefined, amount: 0, category: fees }] : []))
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
export function useFakeTransactions({ transactions: some = someTransactions, older: before = [], tagged: earlier = [], categories: cats = someCategories, refuse }: Options) {
  const [written, setTransactions] = useState(some)
  const [counts, setCounts] = useState<FakeCount[]>([])
  const transactions = settle(written, counts)
  const [older, setOlder] = useState(before)
  const [tagged, setTagged] = useState(earlier)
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
    // A month from before can be opened from the reports: then it is there.
    const before = filters.month && filters.month < (transactions.map((x) => x.date).sort()[0] ?? '').slice(0, 7)
    const more = filters.tag || before ? [...older, ...tagged] : filters.series ? older : undefined
    const all = more ? [...transactions, ...more].toSorted((a, b) => b.date.localeCompare(a.date)) : transactions
    const months = [...new Set(all.map((x) => x.date.slice(0, 7)))].sort()
    const month = filters.month ?? months.at(-1) ?? 'all'
    const inMonth = all.filter((x) => month === 'all' || x.date.startsWith(month))
    const words = filters.search?.toLowerCase()
    const fees = plain.find((c) => c.names.en === 'Bank fees')?.id
    const hasCategory = ({ category: own, transfer, debt, fee }: Transaction) =>
      filters.category === 'none'
        ? own === undefined && !transfer && !debt
        : transfer
          ? !!fee && filters.category === fees
          : own !== undefined && (own === filters.category || parentOf(own) === filters.category)
    // Unless one account is chosen, a transfer between shown accounts is one line: the side the money left.
    const shows = (id: number) => !filters.account || filters.account.includes(id)
    const joins = ({ transfer }: Transaction) => filters.account?.length !== 1 && !!transfer && shows(Number(transfer.with))
    const isKind = ({ amount, transfer, debt }: Transaction) =>
      filters.kind === 'debt' ? !!debt : filters.kind === (transfer ? 'transfer' : amount > 0 ? 'in' : 'out')
    const isDouble = (x: Transaction) => joins(x) && (x.mirror || (x.amount > 0 && x.transfer?.other))
    const fits = inMonth.filter(
      (x) =>
        shows(x.account) &&
        !isDouble(x) &&
        (!filters.kind || isKind(x)) &&
        (!filters.debt || x.debt?.id === filters.debt) &&
        (!filters.series || x.series === filters.series) &&
        (!filters.tag || x.tags?.some((tag) => tag.id === filters.tag)) &&
        (!filters.amountFrom || Math.abs(x.amount) >= filters.amountFrom) &&
        (!filters.amountTo || Math.abs(x.amount) <= filters.amountTo) &&
        (!filters.rule || [x, ...(x.tags ?? [])].some(({ by }) => by?.source === 'rule' && by.id === filters.rule)) &&
        (filters.category === undefined || hasCategory(x)) &&
        (!words || [x.who, x.description, x.note, x.reference].some((text) => text?.toLowerCase().includes(words))),
    )
    const list = JSON.stringify(filters)
    const pages = loaded.list === list ? loaded.pages : 1
    return {
      data: {
        transactions: fits.slice(0, pages * PAGE_SIZE),
        count: fits.length,
        sum: totalSpent(fits, joins),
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

  /** Changes payments wherever they are, with a way back. */
  function change(one: (x: Transaction) => Transaction) {
    setTransactions((list) => list.map(one))
    setOlder((list) => list.map(one))
    setTagged((list) => list.map(one))
    return {
      undo: async () => {
        await soon()
        setTransactions(transactions)
        setOlder(older)
        setTagged(tagged)
      },
    }
  }

  async function save({ id }: Transaction, { tags, ...fields }: Partial<TransactionFields>) {
    await answer()
    change((x) => {
      if (x.id !== id) return x
      const changed = { ...(tags ? setTags(x, tags) : x), ...fields }
      if (changed.category === x.category) return changed
      return { ...changed, by: changed.category === undefined ? undefined : { source: 'manual' as const } }
    })
    const used = fields.category
    if (used !== undefined) setRecent((list) => [used, ...list.filter((x) => x !== used)].slice(0, 4))
  }

  /** Puts a changed list in place, with a way back. */
  async function put(change: (list: Transaction[]) => Transaction[], check?: number, count?: (list: FakeCount[]) => FakeCount[]) {
    await answer()
    setTransactions(change)
    if (check !== undefined) setAnswered((ids) => [...ids, check])
    if (count) setCounts(count)
    return {
      undo: async () => {
        await soon()
        setTransactions(transactions)
        setAnswered(answered)
        setCounts(counts)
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
    everything: [...transactions, ...older, ...tagged],
    change,
    put,
    answered,
    counts,
    first: some,
    actions: {
      async onTag(ids: number[], tag: number, on: boolean) {
        await answer()
        return change((x) => {
          if (!ids.includes(x.id)) return x
          const others = (x.tags ?? []).map(({ id }) => id).filter((id) => id !== tag)
          return setTags(x, on ? [...others, tag] : others)
        })
      },
      onChoose: (transaction: Transaction, to?: number) => save(transaction, { category: to }),
      async onChooseSeveral(ids: number[], to: number) {
        await answer()
        const stays = (x: Transaction) => !!(x.transfer || x.debt)
        const picked = [...transactions, ...older, ...tagged].filter((x) => ids.includes(x.id))
        const { undo } = change((x) => (ids.includes(x.id) && !stays(x) ? { ...x, category: to, by: { source: 'manual' } } : x))
        setRecent((list) => [to, ...list.filter((x) => x !== to)].slice(0, 4))
        const left = picked.filter(stays).length
        return { payments: picked.length - left, left, undo }
      },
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
      async onMove(category: Category, to: number) {
        await answer()
        setCategories((list) => moveCategory(list, category, to))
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
