import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Account, AccountFields } from '@/lib/accounts'
import type { CashFields, CashTools } from '@/lib/cash'
import { localDay } from '@/lib/format'
import type { Filters, Transaction, TransactionFields } from '@/lib/transactions'

import { CATEGORIES, TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']

/** Balances of accounts change with every payment in cash. */
const ACCOUNTS = ['accounts'] as const
/** The same as in ./rules, which imports this file. */
const RULES = ['rules'] as const

/**
 * The pages keep the raw line as pairs, and the name of the rule that chose the category.
 * @param ruleOf the name of a rule; empty while the rules are not loaded.
 */
export const fromApi = (
  { raw, by, rule, ...transaction }: Schemas['Transaction'],
  ruleOf: (id: number) => string | undefined = () => undefined,
): Transaction => ({
  ...transaction,
  raw: raw?.map(({ name, value }) => [name, value]),
  by: by === 'manual' ? { source: 'manual' } : by === 'rule' && rule ? { source: 'rule', id: rule, rule: ruleOf(rule) ?? '' } : undefined,
})

/** What the server can filter by. Debts, recurring payments and tags come with their milestones. */
const queryOf = ({ month, account, category, kind, rule, search }: Filters) => ({
  month,
  account,
  category: category === undefined ? undefined : String(category),
  kind,
  rule,
  search,
})

/** One payment, with the line of its statement. */
export function useTransaction(id?: number) {
  return useQuery({
    queryKey: [...TRANSACTIONS, 'one', id],
    queryFn: () => unwrap(api.GET('/api/transactions/{id}', { params: { path: { id: id! } } })),
    enabled: id !== undefined,
  })
}

/** The payments that fit the filters, a page at a time. The old list stays while the next one loads. */
export function useTransactions(filters: Filters, ruleOf?: (id: number) => string | undefined) {
  const query = useInfiniteQuery({
    queryKey: [...TRANSACTIONS, queryOf(filters)],
    queryFn: ({ pageParam }) =>
      unwrap(api.GET('/api/transactions', { params: { query: { ...queryOf(filters), offset: pageParam } } })),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((sum, page) => sum + page.transactions.length, 0)
      return loaded < last.count ? loaded : undefined
    },
    placeholderData: keepPreviousData,
  })
  const pages = query.data?.pages
  const first = pages?.[0]
  return {
    ...query,
    list: first && {
      transactions: pages.flatMap((page) => page.transactions.map((x) => fromApi(x, ruleOf))),
      count: first.count,
      sum: first.sum,
      month: first.month,
      months: first.months,
      summary: first.summary,
    },
  }
}

const toCash = ({ account, date, amount, category, who }: CashFields | Transaction): Schemas['CashFields'] => ({
  account,
  date,
  amount,
  category,
  who,
})

/** @param saveAccount makes a wallet for a family that has none yet. */
export function useTransactionActions(saveAccount: (fields: AccountFields) => Promise<Account>) {
  const queryClient = useQueryClient()
  const changed = async <T>(call: Promise<T>, keys: readonly (readonly string[])[]) => {
    const result = await call
    await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })))
    return result
  }
  // The categories know how many payments they have and which ones were chosen last, rules how many they sorted.
  const update = ({ id }: Transaction, body: Schemas['TransactionFields']) =>
    changed(unwrap(api.PUT('/api/transactions/{id}', { params: { path: { id } }, body })), [TRANSACTIONS, CATEGORIES, RULES])
  const cash = (call: Promise<unknown>) => changed(call, [TRANSACTIONS, CATEGORIES, ACCOUNTS, RULES])
  const create = async (fields: CashFields | Transaction) => (await cash(unwrap(api.POST('/api/cash', { body: toCash(fields) })))) as { id: number }
  const remove = (id: number) => cash(unwrap(api.DELETE('/api/cash/{id}', { params: { path: { id } } })))
  const put = (id: number, fields: CashFields | Transaction) =>
    cash(unwrap(api.PUT('/api/cash/{id}', { params: { path: { id } }, body: toCash(fields) })))

  /** Counting the cash comes with withdrawals (M5). */
  const tools: Omit<CashTools, 'categories' | 'recent'> = {
    today: localDay(new Date().toISOString()),
    notRecorded: {},
    onSaveAccount: saveAccount,
    onSaveCash: async (fields, old) => {
      if (old) {
        await put(old.id, fields)
        return { undo: () => put(old.id, old) }
      }
      const { id } = await create(fields)
      return { undo: () => remove(id) }
    },
    onDeleteCash: async (payment) => {
      await remove(payment.id)
      return { undo: () => create(payment) }
    },
  }

  return {
    /** Without a category it has none again. The note stays. */
    choose: (transaction: Transaction, category?: number) => update(transaction, { category, note: transaction.note ?? '' }),
    save: (transaction: Transaction, { category, note }: TransactionFields) => update(transaction, { category, note: note ?? '' }),
    cash: tools,
  }
}
