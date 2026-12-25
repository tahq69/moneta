import { useNavigate, useSearch } from '@tanstack/react-router'
import { BanknoteIcon, ChevronRightIcon, CircleCheckIcon, CopyCheckIcon, FileDownIcon, PlusIcon, ReceiptTextIcon, SearchXIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccountActions, useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDebtActions, useDebts } from '@/api/debts'
import { useSeriesActions, useSeriesOverview } from '@/api/series'
import { useRuleActions, useRuleNames } from '@/api/rules'
import { useTagActions, useTags } from '@/api/tags'
import { useTransactionActions, useTransactions } from '@/api/transactions'
import { CategoryPicker } from '@/components/CategoryPicker'
import { Columns } from '@/components/Columns'
import { DebtPaymentSheet } from '@/components/DebtPaymentSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { CategoryMark, Mark, TransferMark } from '@/components/Mark'
import { MonthPicker } from '@/components/MonthPicker'
import { MonthSummary } from '@/components/MonthSummary'
import { SeriesPaymentSheet } from '@/components/SeriesPaymentSheet'
import { PairChecksSheet } from '@/components/PairChecksSheet'
import { Panel } from '@/components/Panel'
import { SelectionBar } from '@/components/SelectionBar'
import { TagPicker } from '@/components/TagPicker'
import { TaxPaymentSheet } from '@/components/TaxPaymentSheet'
import { TransactionFilters } from '@/components/TransactionFilters'
import { type TransactionActions, TransactionMenu } from '@/components/TransactionMenu'
import { TransactionRow } from '@/components/TransactionRow'
import { TransactionSheet } from '@/components/TransactionSheet'
import { TransferSheet } from '@/components/TransferSheet'
import { useCash } from '@/components/useCash'
import { WithdrawalsSheet } from '@/components/WithdrawalsSheet'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type CashTools, walletsOf } from '@/lib/cash'
import { type Category, useCategories } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDay, formatMoney } from '@/lib/format'
import type { Series, SeriesFields, SeriesGuess } from '@/lib/recurring'
import { type Done, type Result, resultName } from '@/lib/rules'
import { nextColor, type Tag, tagColor, type TagFields, tagsOn } from '@/lib/tags'
import type { TaxChoice } from '@/lib/tax'
import {
  byDay,
  countFilters,
  type DebtLink,
  type Filters,
  type MonthSummary as Summary,
  otherSide,
  PAGE_SIZE,
  paymentName,
  type PairCheck,
  readFilters,
  toSearch,
  type Transaction,
  type TransactionFields,
  type TransferTarget,
} from '@/lib/transactions'
import { usePhone } from '@/lib/usePhone'
import { useTint } from '@/lib/useTint'

type Undoable = Pick<Done, 'undo'>

type Data = {
  /**
   * The pages that are loaded so far, the newest first. Unless one account is chosen, a transfer between two
   * accounts that the list shows is one line, its outgoing one, and a line that Moneta added is not repeated.
   */
  transactions: Transaction[]
  /** How many payments fit the filters, also those that are not loaded yet, and their sum without transfers. */
  count: number
  sum: number
  /** What is shown: a month "2026-11", a year "2026", or "all". */
  month: string
  /** All months with payments. Empty: there are no payments at all. */
  months: string[]
  /** Of the month or year; the other filters do not change it. */
  summary: Summary
  categories: Category[]
  /** Ids of the last used categories, the newest first. */
  recent: number[]
  /** Payments of the month that may be transfers: Moneta is not sure. */
  checks?: PairCheck[]
  /** Cash that was taken out this month, when it is not clear whose wallet it went to. */
  withdrawals?: Transaction[]
  /** The name of the rule in the filters. */
  rule?: string
  /** Missing in stories that do not need them. */
  tags?: Tag[]
  debts?: Debt[]
  series?: Series[]
  accounts: Account[]
  people: Person[]
}
/** Needed from M3 on. */
type Basics = {
  onFilters: (filters: Filters) => void
  onMore: () => Promise<unknown>
  /** Without a category it has none again. */
  onChoose: (transaction: Transaction, category?: number) => Promise<unknown>
  /**
   * One category for several payments, by hand. Transfers and payments of debts stay what they are: `left` of
   * them. No way back: nothing changed.
   */
  onChooseSeveral: (payments: number[], category: number) => Promise<{ payments: number; left: number; undo?: Undoable['undo'] }>
  onSave: (transaction: Transaction, fields: TransactionFields) => Promise<unknown>
  onOpenImport: () => void
  /** What people write down themselves. */
  cash: Omit<CashTools, 'categories' | 'recent'>
}
/** What later milestones bring; what is missing is not offered. Rules M4, transfers and cash M5, debts M6, recurring M7, tags M11, tax M12 (not connected yet). */
type Later = {
  /** Opens the page that makes a rule from this payment. Only when people ask for it: choosing a category never does. */
  onMakeRule: (transaction: Transaction) => void
  onOpenRule: NonNullable<TransactionActions['onOpenRule']>
  /** Rules may sort the payment again. Answers with what it has now. */
  onRelease: (transaction: Transaction) => Promise<Result & Undoable>
  /** Payments in other accounts that can be the other side of this one. */
  onFindSides: (transaction: Transaction) => Promise<Transaction[]>
  onTransfer: (transaction: Transaction, to: TransferTarget, other?: number) => Promise<Undoable>
  /** Both sides are payments like any other again. */
  onNotTransfer: (transaction: Transaction) => Promise<Undoable>
  onAnswer: (check: PairCheck, other?: Transaction) => Promise<Undoable>
  /** The wallet the cash went to. Without one nobody follows it. */
  onWithdrawal: (withdrawal: Transaction, wallet?: number) => Promise<Undoable>
  onDebt: (transaction: Transaction, debt: DebtLink) => Promise<Undoable>
  /** It is a payment like any other again. */
  onNotDebt: (transaction: Transaction) => Promise<Undoable>
  /** Without one: all debts. */
  onOpenDebt: (debt?: number) => void
  /** Looks for payments like this one, to see how often they come. */
  onGuessSeries: (transaction: Transaction) => Promise<SeriesGuess>
  /** `alike`: others with the same words join too, now and later. */
  onSeries: (transaction: Transaction, to: number | SeriesFields, alike: boolean) => Promise<Done>
  onNotSeries: (transaction: Transaction) => Promise<Undoable>
  onOpenSeries: (series: number) => void
  /** Gives these payments a tag, or takes it away. */
  onTag: (payments: number[], tag: number, on: boolean) => Promise<Undoable>
  onNewTag: (fields: TagFields) => Promise<Tag>
  /** What the tag cost. */
  onOpenTag: (tag: number) => void
  /** Says what these payments count as for the tax refund. */
  onTax: (payments: number[], choice: TaxChoice) => Promise<Undoable>
}
type Actions = Basics & Partial<Later>
type Props = Actions & {
  /** They are the search part of the address (see readFilters). */
  filters: Filters
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The payments on the server. The filters are the search part of the address. */
export function Transactions() {
  const filters = readFilters(useSearch({ strict: false }))
  const navigate = useNavigate()
  const ruleOf = useRuleNames()
  const list = useTransactions(filters, ruleOf)
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const { save } = useAccountActions()
  const actions = useTransactionActions(save)
  const rules = useRuleActions()
  const debts = useDebts()
  const debtActions = useDebtActions()
  const recurring = useSeriesOverview()
  const seriesActions = useSeriesActions()
  const tags = useTags()
  const tagActions = useTagActions()
  const queries = [list, categories, accounts, people, debts, recurring, tags]
  const failed = queries.find((q) => q.error)?.error
  return (
    <TransactionsPage
      filters={filters}
      data={
        list.list &&
        categories.data &&
        accounts.data &&
        people.data &&
        debts.data &&
        recurring.data &&
        tags.data && {
          ...list.list,
          tags: tags.data,
          ...categories.data,
          rule: ruleOf(filters.rule),
          accounts: accounts.data,
          people: people.data,
          debts: debts.data.debts,
          series: recurring.data.series,
        }
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onFilters={(next) => void navigate({ to: '/transactions', search: toSearch(next) as Filters })}
      onMore={() => list.fetchNextPage()}
      onChoose={actions.choose}
      onChooseSeveral={actions.chooseSeveral}
      onSave={actions.save}
      onOpenImport={() => void navigate({ to: '/import' })}
      cash={{ ...actions.cash, notRecorded: categories.data?.notRecorded ?? {} }}
      onMakeRule={({ id, category }) => void navigate({ to: '/rules/new', search: { payment: id, category } })}
      onOpenRule={(id) => void navigate({ to: '/rules/$id', params: { id: String(id) } })}
      onRelease={rules.release}
      onFindSides={actions.findSides}
      onTransfer={actions.transfer}
      onNotTransfer={actions.notTransfer}
      onAnswer={actions.answer}
      onWithdrawal={actions.withdrawal}
      onDebt={({ id }, link) => debtActions.markPayment(id, link)}
      onNotDebt={({ id }) => debtActions.unmarkPayment(id)}
      onGuessSeries={seriesActions.guess}
      onSeries={seriesActions.mark}
      onNotSeries={seriesActions.unmark}
      onOpenSeries={(id) => void navigate({ to: '/recurring/$id', params: { id: String(id) } })}
      onTag={(payments, tag, on) => tagActions.set(payments, [tag], on)}
      onNewTag={tagActions.create}
      onOpenTag={(tag) => void navigate({ to: '/reports/tags/$id', params: { id: String(tag) } })}
      onOpenDebt={(debt) =>
        void (debt === undefined ? navigate({ to: '/debts' }) : navigate({ to: '/debts/$id', params: { id: String(debt) } }))
      }
    />
  )
}

export function TransactionsPage({ data, error, onRetry, ...props }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  if (data.months.length === 0) return <NoPayments {...data} cash={props.cash} onOpenImport={props.onOpenImport} />
  return <TransactionList {...data} {...props} />
}

function TransactionList({ filters, ...props }: Data & Actions & { filters: Filters }) {
  const { onFilters, onMore, onChoose, onChooseSeveral, onSave, onMakeRule, onOpenRule, onRelease, ...rest } = props
  const { onFindSides, onTransfer, onNotTransfer, onAnswer, onDebt, onNotDebt, onOpenDebt, checks = [], withdrawals = [], onWithdrawal, cash: tools, ...others } = rest
  const { onGuessSeries, onSeries, onNotSeries, onOpenSeries, onTag, onNewTag, onOpenTag, onTax, ...data } = others
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const { transactions, count, sum, month, summary, categories, recent, debts = [], series = [], tags = [], accounts, people } = data
  const views = useCategories(categories)
  const cash = useCash({ ...tools, categories, recent }, accounts, people)
  /** Wages are never a part of the tax refund. Money back from a doctor is: it makes the sum smaller. */
  const taxOf = ({ category }: Transaction) =>
    !onTax || categories.find((c) => c.id === category)?.kind === 'income'
      ? undefined
      : (transaction: Transaction) => {
          closeSheet()
          setTaxing(({ time }) => ({ open: true, transaction, time: time + 1 }))
        }
  // What is open stays while it slides out, and every opening starts afresh.
  const [sheet, setSheet] = useState<{ open: boolean; transaction?: Transaction; time: number }>({
    open: false,
    time: 0,
  })
  const [picker, setPicker] = useState<{ open: boolean; transaction?: Transaction; payments?: number[]; button: HTMLElement | null }>({
    open: false,
    button: null,
  })
  const [transfer, setTransfer] = useState<{ open: boolean; transaction?: Transaction; time: number }>({
    open: false,
    time: 0,
  })
  const [paying, setPaying] = useState<{ open: boolean; transaction?: Transaction; time: number }>({
    open: false,
    time: 0,
  })
  const [repeating, setRepeating] = useState<{ open: boolean; transaction?: Transaction; time: number }>({
    open: false,
    time: 0,
  })
  const [taxing, setTaxing] = useState<{ open: boolean; transaction?: Transaction; time: number }>({ open: false, time: 0 })
  const [checking, setChecking] = useState(false)
  const [asking, setAsking] = useState(false)
  const [tagging, setTagging] = useState<{ open: boolean; payments: number[]; button: HTMLElement | null }>({
    open: false,
    payments: [],
    button: null,
  })
  /** Ids of those that are chosen. Undefined: people do not choose several. */
  const [several, setSeveral] = useState<number[]>()
  const [loadingMore, setLoadingMore] = useState(false)
  const chosen = filters.category ?? (filters.kind === 'debt' && !filters.debt ? 'debts' : undefined)
  const tagOf = (id?: number) => tags.find((tag) => tag.id === id)
  const tag = tagOf(filters.tag)
  useTint(typeof chosen === 'number' ? views.get(chosen)?.color : tag && tagColor(tag))

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const nameOf = (transaction: Transaction) => paymentName(transaction, t)
  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const debtOf = ({ debt }: Transaction) => debt && debts.find((d) => d.id === debt.id)
  const seriesOf = (id?: number) => series.find((s) => s.id === id)
  const wording = { t, accountOf, debtOf: (id: number) => debts.find((d) => d.id === id)?.name ?? '' }
  const otherOf = ({ transfer: moved, counted }: Transaction) => {
    if (!moved) return undefined
    // More cash than Moneta knew of: it came from an account whose statement is not here yet.
    if (counted !== undefined) return { name: t('cash.fromUnknown'), side: 'waiting' as const }
    return {
      name: moved.with === 'outside' ? t('transfers.outside') : accountOf(moved.with),
      side: otherSide(moved, accounts.find((a) => a.id === moved.with)?.noStatements),
    }
  }
  const all = month === 'all'
  const oneAccount = filters.account?.length === 1 ? filters.account[0] : undefined
  // A transfer is one line, neither in nor out, when the list has both of its accounts.
  const isWhole = ({ transfer }: Transaction) =>
    !!transfer && !oneAccount && (!filters.account || filters.account.includes(Number(transfer.with)))
  // Only what is on the page: nobody should change a payment without seeing it.
  const possible = transactions.filter((x) => !x.mirror).map((x) => x.id)
  const picked = several?.filter((id) => possible.includes(id)) ?? []
  const pick = (ids: number[], on: boolean) =>
    setSeveral(on ? [...new Set([...picked, ...ids])] : picked.filter((id) => !ids.includes(id)))
  // What the list of categories is open for: one payment, or those that are chosen.
  const sortedNow = picker.payments ? transactions.filter((x) => picker.payments!.includes(x.id)) : picker.transaction ? [picker.transaction] : []
  const taggedNow = transactions.filter((x) => tagging.payments.includes(x.id))
  const { all: onAll, some: onSome } = tagsOn(taggedNow)
  const clear = () => onFilters({ month: filters.month })

  async function choose(transaction: Transaction, category?: number) {
    const before = transaction.category
    if (before === category) return
    const name = nameOf(transaction)
    try {
      await onChoose(transaction, category)
      const undo = () => void choose({ ...transaction, category }, before)
      toast.success(
        category === undefined
          ? t('transactions.cleared', { name })
          : t('transactions.chosen', { name, category: views.get(category)?.path }),
        // One message at a time: people go through many payments in a row.
        { id: 'category', action: { label: t('common.undo'), onClick: undo } },
      )
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  async function chooseSeveral(payments: number[], category: number) {
    try {
      const { payments: count, left, undo } = await onChooseSeveral(payments, category)
      const chosen = count ? t('transactions.severalChosen', { count, category: views.get(category)?.path }) : ''
      const kept = left ? t('transactions.severalLeft', { count: left }) : ''
      tell([chosen, kept].filter(Boolean).join(' '), undo)
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  /** Says what happened to a payment, with the way back if there is one. One message at a time. */
  function tell(text: string, undo?: () => Promise<unknown>) {
    const back = () => void undo?.().catch((problem: Error) => toast.error(problem.message))
    toast.success(text, { id: 'category', action: undo && { label: t('common.undo'), onClick: back } })
  }

  const closeSheet = () => setSheet((s) => ({ ...s, open: false }))
  /** What only exists from its milestone on. */
  const when = <A, B>(given: A | undefined, make: (given: A) => B) => (given ? make(given) : undefined)
  const actions: TransactionActions = {
    onTransfer: when(onTransfer, () => (transaction: Transaction) => {
      closeSheet()
      setTransfer(({ time }) => ({ open: true, transaction, time: time + 1 }))
    }),
    onNotTransfer: when(onNotTransfer, (run) => async (transaction: Transaction) => {
      closeSheet()
      try {
        const { undo } = await run(transaction)
        tell(t('transfers.removed', { name: nameOf(transaction) }), undo)
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    }),
    onDebt: when(onDebt, () => (transaction: Transaction) => {
      closeSheet()
      setPaying(({ time }) => ({ open: true, transaction, time: time + 1 }))
    }),
    onNotDebt: when(onNotDebt, (run) => async (transaction: Transaction) => {
      closeSheet()
      try {
        const { undo } = await run(transaction)
        tell(t('debts.paymentRemoved', { name: nameOf(transaction) }), undo)
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    }),
    onSeries: when(onSeries, () => (transaction: Transaction) => {
      closeSheet()
      setRepeating(({ time }) => ({ open: true, transaction, time: time + 1 }))
    }),
    onNotSeries: when(onNotSeries, (run) => async (transaction: Transaction) => {
      closeSheet()
      try {
        const { undo } = await run(transaction)
        tell(t('recurring.removed', { name: nameOf(transaction) }), undo)
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    }),
    onEdit: (transaction) => {
      closeSheet()
      cash.change(transaction)
    },
    onDelete: (transaction) => {
      closeSheet()
      void cash.remove(transaction)
    },
    onMakeRule,
    onOpenRule,
    onRelease: when(onRelease, (run) => async (transaction: Transaction) => {
      const name = nameOf(transaction)
      closeSheet()
      try {
        const { undo, ...result } = await run(transaction)
        const given = resultName(result, (id) => views.get(id)?.path, wording)
        tell(given ? t('transactions.chosen', { name, category: given }) : t('transactions.releasedNone', { name }), undo)
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    }),
  }

  async function changeTag(id: number, on: boolean, name = tagOf(id)?.name) {
    try {
      const { undo } = await onTag!(tagging.payments, id, on) // the list of tags opens only with onTag
      tell(t(on ? 'tags.added' : 'tags.removed', { name, count: tagging.payments.length }), undo)
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }
  async function createTag(name: string) {
    try {
      const { id } = await onNewTag!({ name, color: nextColor(tags) })
      await changeTag(id, true, name)
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  async function more() {
    setLoadingMore(true)
    try {
      await onMore()
    } catch (problem) {
      toast.error((problem as Error).message)
    } finally {
      setLoadingMore(false)
    }
  }

  return (
    <Columns
      side={
        <>
          <div className="-ml-3 lg:ml-0 lg:self-center">
            <MonthPicker
              value={month}
              months={data.months}
              onValueChange={(next) => onFilters({ ...filters, month: next })}
            />
          </div>
          <MonthSummary
            month={month}
            summary={summary}
            categories={views}
            chosen={chosen}
            onChoose={(part) => {
              // What paid back debts is no category, but people choose it like one.
              const kind = filters.kind === 'debt' ? undefined : filters.kind
              onFilters({
                ...filters,
                debt: undefined,
                ...(part === 'debts' ? { category: undefined, kind: 'debt' } : { category: part, kind }),
              })
            }}
          />
        </>
      }
    >
      <Panel className="flex flex-col gap-5">
        <TransactionFilters
          filters={filters}
          onFilters={onFilters}
          accounts={accounts}
          people={people}
          categories={categories}
          recent={recent}
          tags={tags}
          count={count}
          action={
            <Button
              size={phone ? 'icon' : 'default'}
              aria-haspopup="dialog"
              aria-label={phone ? t('cash.one') : undefined}
              className={phone ? 'size-11!' : 'h-11!'}
              onClick={() => cash.pay(walletsOf(accounts, people).find((a) => a.id === oneAccount)?.id)}
            >
              <PlusIcon aria-hidden className={phone ? 'size-5' : undefined} />
              {!phone && t('cash.one')}
            </Button>
          }
        />
        {summary.unsorted > 0 && chosen !== 'none' && (
          <ListRow
            mark={<CategoryMark />}
            title={t('transactions.unsorted', { count: summary.unsorted })}
            detail={t('transactions.unsortedHint')}
            end={<ChevronRightIcon aria-hidden className="size-5" />}
            onClick={() => onFilters({ month: filters.month, category: 'none' })}
          />
        )}
        {checks.length > 0 && (
          <ListRow
            mark={<TransferMark />}
            title={t('transfers.checks', { count: checks.length })}
            detail={t('transfers.checksHint')}
            end={<ChevronRightIcon aria-hidden className="size-5" />}
            onClick={() => setChecking(true)}
          />
        )}
        {withdrawals.length > 0 && (
          <ListRow
            mark={
              <Mark>
                <BanknoteIcon strokeWidth={1.5} />
              </Mark>
            }
            title={t('cash.withdrawals', { count: withdrawals.length })}
            detail={t('cash.withdrawalsHint')}
            end={<ChevronRightIcon aria-hidden className="size-5" />}
            onClick={() => setAsking(true)}
          />
        )}
        {countFilters(filters) > 0 && count > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:flex-nowrap">
            <p aria-live="polite" className="tabular-nums">
              {data.rule && <span className="block">{t('transactions.byRule', { rule: data.rule })}</span>}
              {filters.debt && <span className="block">{t('debts.paymentsOf', { name: wording.debtOf(filters.debt) })}</span>}
              {filters.series && <span className="block">{t('recurring.paymentsOf', { name: seriesOf(filters.series)?.name })}</span>}
              {tag && <span className="block">{t('tags.paymentsWith', { name: tag.name })}</span>}
              {filters.kind === 'transfer' && !filters.account
                ? t('transfers.found', { count })
                : `${t('transactions.found', { count })} · ${money(sum)}`}
            </p>
            <div className="flex flex-wrap max-md:-ml-4.5 md:-mr-4 md:shrink-0">
              {tag && onOpenTag && (
                <Button variant="ghost" onClick={() => onOpenTag(tag.id)}>
                  {t('tags.openReport')}
                </Button>
              )}
              <Button variant="ghost" onClick={clear}>
                {t('transactions.showAll')}
              </Button>
            </div>
          </div>
        )}
        {count === 0 && (
          <Nothing
            done={chosen === 'none' && countFilters(filters) === 1}
            onAllMonths={all ? undefined : () => onFilters({ ...filters, month: 'all' })}
            onClear={clear}
          />
        )}
        {byDay(transactions).map(({ date, transactions: day }, i) => (
          <section key={date} aria-label={formatDay(date, i18n.language, all)}>
            <div className={`mb-1 flex items-center justify-between gap-4 ${several || i === 0 ? 'min-h-9' : ''}`}>
              <h2 className="text-sm text-muted-foreground">{formatDay(date, i18n.language, all)}</h2>
              {several ? (
                <WholeDay day={day.filter((x) => !x.mirror).map((x) => x.id)} chosen={picked} onPick={pick} />
              ) : (
                // Offered where there are tags, as the list of them opens from the bar (spec §5.2).
                i === 0 &&
                onTag && (
                  <Button variant="ghost" className="-mr-4 max-md:-my-1" onClick={() => setSeveral([])}>
                    <CopyCheckIcon aria-hidden />
                    {t('transactions.severalStart')}
                  </Button>
                )
              )}
            </div>
            <ul>
              {day.map((transaction) => {
                const choosing = picker.open && picker.transaction?.id === transaction.id
                const open = () => setSheet((s) => ({ open: true, transaction, time: s.time + 1 }))
                const other = otherOf(transaction)
                const { id } = transaction
                const on = picked.includes(id)
                return (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    category={transaction.category === undefined ? undefined : views.get(transaction.category)}
                    other={other?.name}
                    debt={debtOf(transaction)}
                    whole={isWhole(transaction)}
                    account={oneAccount || accounts.length < 2 ? undefined : accountOf(transaction.account)}
                    tags={transaction.tags?.flatMap((link) => tagOf(link.id) ?? [])}
                    choosing={choosing}
                    onOpen={open}
                    tick={several && { on, onTick: transaction.mirror ? undefined : () => pick([id], !on) }}
                    menu={
                      phone ? undefined : several || transaction.mirror || transaction.counted !== undefined ? null : (
                        <TransactionMenu
                          transaction={transaction}
                          name={nameOf(transaction)}
                          onOpen={open}
                          onTags={onTag && ((button) => setTagging({ open: true, payments: [id], button }))}
                          {...actions}
                          onTax={taxOf(transaction)}
                        />
                      )
                    }
                    onChooseCategory={(button) => setPicker({ open: !choosing, transaction, button })}
                  />
                )
              })}
            </ul>
          </section>
        ))}
        {count > transactions.length && (
          <Button variant="secondary" className="self-start" disabled={loadingMore} onClick={() => void more()}>
            {loadingMore && <Spinner aria-hidden />}
            {t('common.showMore', { count: Math.min(PAGE_SIZE, count - transactions.length) })}
          </Button>
        )}
        {several && (
          <SelectionBar
            count={picked.length}
            onAll={picked.length < possible.length ? () => pick(possible, true) : undefined}
            sorting={picker.open && !!picker.payments}
            onCategory={(button) => setPicker({ open: !picker.open, payments: picked, button })}
            tagging={tagging.open}
            onTags={(button) => setTagging({ open: !tagging.open, payments: picked, button })}
            onClose={() => {
              setSeveral(undefined)
              setTagging((old) => ({ ...old, open: false }))
              setPicker((old) => ({ ...old, open: false }))
            }}
          />
        )}
      </Panel>
      <TagPicker
        open={tagging.open}
        onClose={() => setTagging((old) => ({ ...old, open: false }))}
        anchor={tagging.button}
        tags={tags}
        value={onAll}
        some={onSome}
        about={
          taggedNow.length === 1
            ? `${nameOf(taggedNow[0])} · ${money(taggedNow[0].amount)}`
            : t('transactions.severalCount', { count: tagging.payments.length })
        }
        onToggle={(id, on) => void changeTag(id, on)}
        onCreate={(name) => void createTag(name)}
      />
      <CategoryPicker
        open={picker.open}
        onClose={() => setPicker((old) => ({ ...old, open: false }))}
        anchor={picker.button}
        categories={categories}
        recent={recent}
        first={sortedNow.length && sortedNow.every((x) => x.amount > 0) ? 'income' : 'spending'}
        about={
          picker.payments
            ? t('transactions.severalCount', { count: picker.payments.length })
            : picker.transaction && `${nameOf(picker.transaction)} · ${money(picker.transaction.amount)}`
        }
        // Several with different categories: none is marked.
        value={sortedNow.every((x) => x.category === sortedNow[0].category) ? sortedNow[0]?.category : undefined}
        onChoose={(category) => {
          if (typeof category !== 'number') return
          void (picker.payments ? chooseSeveral(picker.payments, category) : choose(picker.transaction!, category))
        }}
      />
      {sheet.transaction && (
        <TransactionSheet
          key={sheet.time}
          open={sheet.open}
          onClose={closeSheet}
          transaction={sheet.transaction}
          account={accountOf(sheet.transaction.account)}
          other={otherOf(sheet.transaction)}
          debt={debtOf(sheet.transaction)}
          onOpenDebt={onOpenDebt}
          series={seriesOf(sheet.transaction.series)}
          onOpenSeries={onOpenSeries}
          categories={categories}
          recent={recent}
          tags={tags}
          onNewTag={onNewTag}
          {...actions}
          onTax={taxOf(sheet.transaction)}
          onSave={async (fields) => {
            await onSave(sheet.transaction!, fields)
            closeSheet()
            toast.success(t('transactions.saved', { name: nameOf(sheet.transaction!) }))
          }}
        />
      )}
      {transfer.transaction && (
        <TransferSheet
          key={`transfer-${transfer.time}`}
          open={transfer.open}
          onClose={() => setTransfer((old) => ({ ...old, open: false }))}
          transaction={transfer.transaction}
          accounts={accounts}
          people={people}
          onFind={onFindSides!}
          onSave={async (to, other) => {
            const { undo } = await onTransfer!(transfer.transaction!, to, other)
            setTransfer((old) => ({ ...old, open: false }))
            const account = to === 'outside' ? t('transfers.outside') : accountOf(to)
            tell(t('transfers.saved', { name: nameOf(transfer.transaction!), account }), undo)
          }}
        />
      )}
      {paying.transaction && (
        <DebtPaymentSheet
          key={`debt-${paying.time}`}
          open={paying.open}
          onClose={() => setPaying((old) => ({ ...old, open: false }))}
          transaction={paying.transaction}
          account={accountOf(paying.transaction.account)}
          debts={debts}
          onOpenDebts={() => onOpenDebt?.()}
          onSave={async (debt) => {
            const { undo } = await onDebt!(paying.transaction!, debt)
            setPaying((old) => ({ ...old, open: false }))
            tell(t('transactions.chosen', { name: nameOf(paying.transaction!), category: wording.debtOf(debt.id) }), undo)
          }}
        />
      )}
      {repeating.transaction && (
        <SeriesPaymentSheet
          key={`series-${repeating.time}`}
          open={repeating.open}
          onClose={() => setRepeating((old) => ({ ...old, open: false }))}
          transaction={repeating.transaction}
          account={accountOf(repeating.transaction.account)}
          series={series}
          onGuess={() => onGuessSeries!(repeating.transaction!)}
          onSave={async (to, alike) => {
            const { changed, undo } = await onSeries!(repeating.transaction!, to, alike)
            setRepeating((old) => ({ ...old, open: false }))
            const name = typeof to === 'number' ? seriesOf(to)?.name : to.name
            tell(t('recurring.joined', { name, count: changed }), undo)
          }}
        />
      )}
      {taxing.transaction && (
        <TaxPaymentSheet
          key={`tax-${taxing.time}`}
          open={taxing.open}
          onClose={() => setTaxing((old) => ({ ...old, open: false }))}
          payment={{ ...taxing.transaction, amount: -taxing.transaction.amount }}
          choice={taxing.transaction.tax}
          people={people}
          onSave={async (choice) => {
            const { undo } = await onTax!([taxing.transaction!.id], choice)
            setTaxing((old) => ({ ...old, open: false }))
            const name = people.find((p) => p.id === choice.person)?.name
            tell(choice.kind === 'none' ? t('tax.savedNone') : t('tax.saved', { kind: t(`tax.kinds.${choice.kind}`), name }), undo)
          }}
        />
      )}
      <WithdrawalsSheet
        open={asking}
        onClose={() => setAsking(false)}
        withdrawals={withdrawals}
        accounts={accounts}
        people={people}
        categoryOf={(id) => (id === undefined ? undefined : views.get(id))}
        onAnswer={async (withdrawal, wallet) => {
          try {
            const { undo } = await onWithdrawal!(withdrawal, wallet)
            const name = nameOf(withdrawal)
            tell(wallet ? t('transfers.saved', { name, account: accountOf(wallet) }) : t('cash.notFollowedNow', { name }), undo)
          } catch (problem) {
            toast.error((problem as Error).message)
          }
        }}
      />
      {cash.sheets}
      <PairChecksSheet
        open={checking}
        onClose={() => setChecking(false)}
        checks={checks}
        accountOf={accountOf}
        onAnswer={async (check, other) => {
          try {
            const { undo } = await onAnswer!(check, other)
            const name = nameOf(check.payment)
            tell(
              other ? t('transfers.saved', { name, account: accountOf(other.account) }) : t('transfers.answeredNo', { name }),
              undo,
            )
          } catch (problem) {
            toast.error((problem as Error).message)
          }
        }}
      />
    </Columns>
  )
}

type WholeDayProps = { day: number[]; chosen: number[]; onPick: (ids: number[], on: boolean) => void }

/** Chooses all payments of a day, or none of them. A trip is often a few whole days. */
function WholeDay({ day, chosen, onPick }: WholeDayProps) {
  const { t } = useTranslation()
  const all = day.every((id) => chosen.includes(id))
  if (day.length < 2) return null
  return (
    <Button variant="ghost" className="-mr-4 max-md:-my-1" onClick={() => onPick(day, !all)}>
      {t(all ? 'transactions.severalDayOff' : 'transactions.severalDay')}
    </Button>
  )
}

type NothingProps = {
  /** The search was for payments without a category, and there are none: good news. */
  done: boolean
  /** Looks in all months; undefined when they are all here already. */
  onAllMonths?: () => void
  onClear: () => void
}

function Nothing({ done, onAllMonths, onClear }: NothingProps) {
  const { t } = useTranslation()
  return (
    <Blank
      icon={done ? <CircleCheckIcon aria-hidden /> : <SearchXIcon aria-hidden />}
      title={t(done ? 'transactions.allSorted' : 'transactions.nothing')}
      text={t(done ? 'transactions.allSortedHint' : 'transactions.nothingHint')}
    >
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onClear}>{t('transactions.showAll')}</Button>
        {onAllMonths && (
          <Button variant="secondary" onClick={onAllMonths}>
            {t('transactions.searchAllMonths')}
          </Button>
        )}
      </div>
    </Blank>
  )
}

type NoPaymentsProps = Pick<Actions, 'onOpenImport' | 'cash'> & Pick<Data, 'categories' | 'recent' | 'accounts' | 'people'>

function NoPayments({ onOpenImport, cash: tools, categories, recent, accounts, people }: NoPaymentsProps) {
  const { t } = useTranslation()
  const cash = useCash({ ...tools, categories, recent }, accounts, people)
  return (
    <Blank
      icon={<ReceiptTextIcon aria-hidden />}
      title={t('transactions.empty')}
      text={t('transactions.emptyHint')}
    >
      <div className="flex flex-wrap justify-center gap-2">
        <Button onClick={onOpenImport}>
          <FileDownIcon aria-hidden />
          {t('transactions.openImport')}
        </Button>
        <Button variant="secondary" onClick={() => cash.pay()}>
          <PlusIcon aria-hidden />
          {t('cash.one')}
        </Button>
      </div>
      {cash.sheets}
    </Blank>
  )
}

type BlankProps = { icon: ReactNode; title: string; text: string; children: ReactNode }

function Blank({ icon, title, text, children }: BlankProps) {
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary [&_svg]:size-9 [&_svg]:stroke-[1.5]">
          {icon}
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{title}</EmptyTitle>
        <EmptyDescription className="text-base">{text}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>{children}</EmptyContent>
    </Empty>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('app.loading')}>
      <Columns
        side={
          <>
            <Skeleton className="h-9 w-48 lg:self-center" />
            <Skeleton className="size-32 rounded-full lg:size-72 lg:self-center" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          <Skeleton className="h-11 w-full" />
          {['w-48', 'w-36', 'w-52', 'w-40', 'w-44'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width} max-w-[45%]`} />
              <Skeleton className="ml-auto h-5 w-20" />
            </div>
          ))}
        </Panel>
      </Columns>
    </div>
  )
}
