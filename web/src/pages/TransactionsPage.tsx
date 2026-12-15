import { ChevronRightIcon, CircleCheckIcon, FileDownIcon, ReceiptTextIcon, SearchXIcon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { CategoryPicker } from '@/components/CategoryPicker'
import { Columns } from '@/components/Columns'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { CategoryMark } from '@/components/Mark'
import { MonthPicker } from '@/components/MonthPicker'
import { MonthSummary } from '@/components/MonthSummary'
import { Panel } from '@/components/Panel'
import { TransactionFilters } from '@/components/TransactionFilters'
import { type TransactionActions, TransactionMenu } from '@/components/TransactionMenu'
import { TransactionRow } from '@/components/TransactionRow'
import { TransactionSheet } from '@/components/TransactionSheet'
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
import { type Category, useCategories } from '@/lib/categories'
import { formatDay, formatMoney } from '@/lib/format'
import {
  byDay,
  countFilters,
  type Filters,
  type MonthSummary as Summary,
  PAGE_SIZE,
  type Transaction,
  type TransactionFields,
} from '@/lib/transactions'
import { usePhone } from '@/lib/usePhone'
import { useTint } from '@/lib/useTint'

type Data = {
  /** The pages that are loaded so far, the newest first. */
  transactions: Transaction[]
  /** How many payments fit the filters, also those that are not loaded yet, and their sum. */
  count: number
  sum: number
  /** The month that is shown: "2026-11", or "all". */
  month: string
  /** All months with payments. Empty: there are no payments at all. */
  months: string[]
  /** Of the month; the other filters do not change it. */
  summary: Summary
  categories: Category[]
  /** Ids of the last used categories, the newest first. */
  recent: number[]
  /** The name of the rule in the filters. */
  rule?: string
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onFilters: (filters: Filters) => void
  onMore: () => Promise<unknown>
  /** Without a category it has none again. */
  onChoose: (transaction: Transaction, category?: number) => Promise<unknown>
  onSave: (transaction: Transaction, fields: TransactionFields) => Promise<unknown>
  onOpenImport: () => void
  /** Opens the page that makes a rule from this payment, with its category chosen. */
  onMakeRule: (transaction: Transaction) => void
  onOpenRule: TransactionActions['onOpenRule']
  /** Rules may sort the payment again. Answers with the category it has now. */
  onRelease: (transaction: Transaction) => Promise<number | undefined>
}
type Props = Actions & {
  /** They are the search part of the address (see readFilters). */
  filters: Filters
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

// Designed in Storybook (Pages/Transactions). M3 connects it to the API and to its place in router.tsx.
export function TransactionsPage({ data, error, onRetry, ...props }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  if (data.months.length === 0) return <NoPayments onOpenImport={props.onOpenImport} />
  return <Transactions {...data} {...props} />
}

function Transactions({ filters, ...props }: Data & Actions & { filters: Filters }) {
  const { onFilters, onMore, onChoose, onSave, onMakeRule, onOpenRule, onRelease, ...data } = props
  const { t, i18n } = useTranslation()
  const phone = usePhone()
  const { transactions, count, sum, month, summary, categories, recent, accounts, people } = data
  const views = useCategories(categories)
  // What is open stays while it slides out, and every opening starts afresh.
  const [sheet, setSheet] = useState<{ open: boolean; transaction?: Transaction; time: number }>({
    open: false,
    time: 0,
  })
  const [picker, setPicker] = useState<{ open: boolean; transaction?: Transaction; button: HTMLElement | null }>({
    open: false,
    button: null,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const chosen = filters.category
  useTint(typeof chosen === 'number' ? views.get(chosen)?.color : undefined)

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const nameOf = ({ who, description }: Transaction) => who || description || t('transactions.noName')
  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const all = month === 'all'
  const clear = () => onFilters({ month: filters.month })

  async function choose(transaction: Transaction, category?: number) {
    const before = transaction.category
    if (before === category) return
    // The first choice for a payment is the moment to make a rule of it.
    if (before === undefined) return onMakeRule({ ...transaction, category })
    await put(transaction, category)
  }

  async function put(transaction: Transaction, category?: number) {
    const before = transaction.category
    const name = nameOf(transaction)
    try {
      await onChoose(transaction, category)
      const undo = () => void put({ ...transaction, category }, before)
      toast.success(
        category === undefined
          ? t('transactions.cleared', { name })
          : t('transactions.chosen', { name, category: views.get(category)?.path }),
        // One message at a time: people go through many payments in a row.
        {
          id: 'category',
          action: { label: t('common.undo'), onClick: undo },
          cancel: category !== undefined && {
            label: t('transactions.makeRuleShort'),
            onClick: () => onMakeRule({ ...transaction, category }),
          },
        },
      )
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  const actions: TransactionActions = {
    onMakeRule,
    onOpenRule,
    onRelease: async (transaction) => {
      const name = nameOf(transaction)
      setSheet((s) => ({ ...s, open: false }))
      try {
        const category = await onRelease(transaction)
        toast.success(
          category === undefined
            ? t('transactions.releasedNone', { name })
            : t('transactions.chosen', { name, category: views.get(category)?.path }),
          { id: 'category', action: { label: t('common.undo'), onClick: () => void put({ ...transaction, category }, transaction.category) } },
        )
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    },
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
            onChoose={(category) => onFilters({ ...filters, category })}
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
          count={count}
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
        {countFilters(filters) > 0 && count > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 md:flex-nowrap">
            <p aria-live="polite" className="tabular-nums">
              {data.rule && <span className="block">{t('transactions.byRule', { rule: data.rule })}</span>}
              {t('transactions.found', { count })} · {money(sum)}
            </p>
            <Button variant="ghost" className="max-md:-ml-4.5 md:-mr-4" onClick={clear}>
              {t('transactions.showAll')}
            </Button>
          </div>
        )}
        {count === 0 && (
          <Nothing
            done={chosen === 'none' && countFilters(filters) === 1}
            onAllMonths={all ? undefined : () => onFilters({ ...filters, month: 'all' })}
            onClear={clear}
          />
        )}
        {byDay(transactions).map(({ date, transactions: day }) => (
          <section key={date} aria-label={formatDay(date, i18n.language, all)}>
            <h2 className="mb-1 text-sm text-muted-foreground">{formatDay(date, i18n.language, all)}</h2>
            <ul>
              {day.map((transaction) => {
                const choosing = picker.open && picker.transaction?.id === transaction.id
                const open = () => setSheet((s) => ({ open: true, transaction, time: s.time + 1 }))
                return (
                  <TransactionRow
                    key={transaction.id}
                    transaction={transaction}
                    category={transaction.category === undefined ? undefined : views.get(transaction.category)}
                    account={filters.account || accounts.length < 2 ? undefined : accountOf(transaction.account)}
                    choosing={choosing}
                    onOpen={open}
                    menu={
                      !phone && (
                        <TransactionMenu transaction={transaction} name={nameOf(transaction)} onOpen={open} {...actions} />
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
      </Panel>
      <CategoryPicker
        open={picker.open}
        onClose={() => setPicker((old) => ({ ...old, open: false }))}
        anchor={picker.button}
        categories={categories}
        recent={recent}
        first={(picker.transaction?.amount ?? 0) > 0 ? 'income' : 'spending'}
        about={picker.transaction && `${nameOf(picker.transaction)} · ${money(picker.transaction.amount)}`}
        value={picker.transaction?.category}
        onChoose={(category) => typeof category === 'number' && void choose(picker.transaction!, category)}
      />
      {sheet.transaction && (
        <TransactionSheet
          key={sheet.time}
          open={sheet.open}
          onClose={() => setSheet((s) => ({ ...s, open: false }))}
          transaction={sheet.transaction}
          account={accountOf(sheet.transaction.account)}
          categories={categories}
          recent={recent}
          {...actions}
          onSave={async (fields) => {
            await onSave(sheet.transaction!, fields)
            setSheet((s) => ({ ...s, open: false }))
            toast.success(t('transactions.saved', { name: nameOf(sheet.transaction!) }))
          }}
        />
      )}
    </Columns>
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

function NoPayments({ onOpenImport }: Pick<Actions, 'onOpenImport'>) {
  const { t } = useTranslation()
  return (
    <Blank
      icon={<ReceiptTextIcon aria-hidden />}
      title={t('transactions.empty')}
      text={t('transactions.emptyHint')}
    >
      <Button onClick={onOpenImport}>
        <FileDownIcon aria-hidden />
        {t('transactions.openImport')}
      </Button>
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
