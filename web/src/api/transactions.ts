import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query'

import type { Account, AccountFields } from '@/lib/accounts'
import type { CashCount, CashFields, CashTools } from '@/lib/cash'
import { localDay } from '@/lib/format'
import type { Done } from '@/lib/rules'
import type { Filters, PairCheck, Part, Transaction, TransactionFields, TransferTarget } from '@/lib/transactions'

import { CATEGORIES, TRANSACTIONS } from './categories'
import { api, unwrap } from './client'
import type { components } from './schema'

type Schemas = components['schemas']
type Undoable = Pick<Done, 'undo'>

/** Balances of accounts change with every payment in cash, and with transfers to accounts without statements. */
const ACCOUNTS = ['accounts'] as const
/** The same as in ./rules, which imports this file. */
const RULES = ['rules'] as const
/** The same as in ./savings. */
const SAVINGS = ['savings'] as const
/** The same as in ./tags, which imports this file: tags show what their payments cost. */
const TAGS = ['tags'] as const

const byOf = (by: Schemas['Transaction']['by'], rule: number | undefined, ruleOf: (id: number) => string | undefined): Transaction['by'] => {
  switch (by) {
    case 'manual':
      return { source: 'manual' }
    case 'auto_match':
      return { source: 'match' }
    case 'rule':
      return rule ? { source: 'rule', id: rule, rule: ruleOf(rule) ?? '' } : undefined
    default:
      return undefined
  }
}

/**
 * The pages keep the raw line as pairs, the name of the rule that chose the category, and call an own account that is
 * not in Moneta 'outside'.
 * @param ruleOf the name of a rule; empty while the rules are not loaded.
 */
export const fromApi = (
  { raw, by, rule, transfer, seriesBy, seriesRule, tags, ...transaction }: Schemas['Transaction'],
  ruleOf: (id: number) => string | undefined = () => undefined,
): Transaction => ({
  ...transaction,
  raw: raw?.map(({ name, value }) => [name, value]),
  by: byOf(by, rule, ruleOf),
  seriesBy:
    seriesBy === 'manual'
      ? { source: 'manual' }
      : seriesBy === 'rule' && seriesRule
        ? { source: 'rule', id: seriesRule, rule: ruleOf(seriesRule) ?? '' }
        : undefined,
  transfer: transfer && { with: transfer.account ?? 'outside', other: transfer.other },
  tags: tags?.map(({ id, by, rule: tagRule }) => ({
    id,
    by: by === 'rule' && tagRule ? { source: 'rule' as const, id: tagRule, rule: ruleOf(tagRule) ?? '' } : { source: 'manual' as const },
  })),
})

/** What the server can filter by. */
const queryOf = ({ month, account, category, kind, rule, debt, series, tag, amountFrom, amountTo, search }: Filters) => ({
  month,
  account,
  category: category === undefined ? undefined : String(category),
  kind,
  rule,
  debt,
  series,
  tag,
  amountFrom,
  amountTo,
  search,
})

/** What paid back debts is no category, but the pages name it 'debts'. */
export const partFromApi = ({ amount, category, debts, inside }: Schemas['Part']): Part => ({
  amount,
  category: debts ? 'debts' : category,
  inside: inside?.map(partFromApi),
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
  const read = (x: Schemas['Transaction']) => fromApi(x, ruleOf)
  return {
    ...query,
    list: first && {
      transactions: pages.flatMap((page) => page.transactions.map(read)),
      count: first.count,
      sum: first.sum,
      month: first.month,
      months: first.months,
      summary: { ...first.summary, parts: first.summary.parts.map(partFromApi) },
      checks: first.checks.map(({ id, payment, candidates }): PairCheck => ({ id, payment: read(payment), candidates: candidates.map(read) })),
      withdrawals: first.withdrawals.map(read),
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

const toAccount = (to: TransferTarget) => (to === 'outside' ? undefined : to)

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
    changed(unwrap(api.PUT('/api/transactions/{id}', { params: { path: { id } }, body })), [TRANSACTIONS, CATEGORIES, RULES, ACCOUNTS, SAVINGS, TAGS])
  // Transfers change balances (Moneta adds sides in accounts without statements) and the savings.
  const everything = [TRANSACTIONS, CATEGORIES, ACCOUNTS, RULES, SAVINGS, TAGS] as const
  const cash = <T>(call: Promise<T>) => changed(call, everything)
  /** A change that the server can undo. */
  const done = async (call: Promise<Schemas['DoneBody']>): Promise<Undoable> => {
    const { undo } = await cash(call)
    return { undo: () => cash(unwrap(api.POST('/api/undo/{id}', { params: { path: { id: undo } } }))) }
  }

  const create = async (fields: CashFields | Transaction) => (await cash(unwrap(api.POST('/api/cash', { body: toCash(fields) })))) as { id: number }
  const remove = (id: number) => cash(unwrap(api.DELETE('/api/cash/{id}', { params: { path: { id } } })))
  const put = (id: number, fields: CashFields | Transaction) =>
    cash(unwrap(api.PUT('/api/cash/{id}', { params: { path: { id } }, body: toCash(fields) })))
  const count = (body: CashCount) => cash(unwrap(api.POST('/api/cash-counts', { body })))

  const tools: Omit<CashTools, 'categories' | 'recent'> = {
    today: localDay(new Date().toISOString()),
    // The categories bring the real ones (useCategoryList).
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
    /** The line of a count goes with its count; the undo counts again. */
    onDeleteCash: async (payment) => {
      await remove(payment.id)
      const { counted, account, date } = payment
      return { undo: () => (counted === undefined ? create(payment) : count({ account, date, amount: counted })) }
    },
    /** A second count of the day takes the place of the first: the undo brings that one back. */
    onCountCash: async (fields) => {
      const { id, replaced } = await count(fields)
      return {
        undo: () => (replaced ? count(replaced) : cash(unwrap(api.DELETE('/api/cash-counts/{id}', { params: { path: { id } } })))),
      }
    },
  }

  return {
    /** Without a category it has none again. The note stays. */
    choose: (transaction: Transaction, category?: number) => update(transaction, { category, note: transaction.note ?? '' }),
    chooseSeveral: async (payments: number[], category: number) => {
      const { undo, ...result } = await cash(unwrap(api.PUT('/api/category-payments', { body: { payments, category } })))
      return {
        ...result,
        undo: undo ? () => cash(unwrap(api.POST('/api/undo/{id}', { params: { path: { id: undo } } }))) : undefined,
      }
    },
    save: (transaction: Transaction, { category, note }: TransactionFields) => update(transaction, { category, note: note ?? '' }),
    cash: tools,
    /** Payments in other accounts that can be the other side of this one. */
    findSides: async ({ id }: Transaction) =>
      (await unwrap(api.GET('/api/transactions/{id}/sides', { params: { path: { id } } }))).transactions.map((x) => fromApi(x)),
    transfer: ({ id }: Transaction, to: TransferTarget, other?: number) =>
      done(unwrap(api.PUT('/api/transactions/{id}/transfer', { params: { path: { id } }, body: { account: toAccount(to), other } }))),
    notTransfer: ({ id }: Transaction) => done(unwrap(api.DELETE('/api/transactions/{id}/transfer', { params: { path: { id } } }))),
    /** Without the other side: it is no transfer, and Moneta does not ask again. */
    answer: ({ payment }: PairCheck, other?: Transaction) =>
      done(unwrap(api.POST('/api/transactions/{id}/transfer-answer', { params: { path: { id: payment.id } }, body: { other: other?.id } }))),
    /** Without a wallet nobody follows that cash. */
    withdrawal: ({ id }: Transaction, wallet?: number) =>
      done(unwrap(api.PUT('/api/transactions/{id}/wallet', { params: { path: { id } }, body: { wallet } }))),
  }
}
