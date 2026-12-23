import { useNavigate, useParams, useSearch } from '@tanstack/react-router'
import { ArrowLeftIcon, PencilIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDebts } from '@/api/debts'
import { useRuleNames } from '@/api/rules'
import { useTagActions, useTagReport, useTags } from '@/api/tags'
import { Columns } from '@/components/Columns'
import { DateField } from '@/components/DateField'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { CategoryMark, DebtMark, TransferMark } from '@/components/Mark'
import { MoneyRing } from '@/components/MoneyRing'
import { MonthBars } from '@/components/MonthBars'
import { Panel } from '@/components/Panel'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type TagActions, useTagSheet } from '@/components/useTagSheet'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDate, formatMoney, formatMonth, formatPeriod } from '@/lib/format'
import { daysOf, periodOf, readReportFilters, type ReportFilters, type Tag, tagColor, type TagReport, yearOf } from '@/lib/tags'
import { paymentName, type Transaction } from '@/lib/transactions'
import { useTint } from '@/lib/useTint'

type Data = {
  report: TagReport
  tags: Tag[]
  categories: Category[]
  debts: Debt[]
  accounts: Account[]
  people: Person[]
}
type Actions = TagActions & {
  onBack: () => void
  onFilters: (filters: ReportFilters) => void
  onOpenPayment: (payment: Transaction) => void
  /** Without payments yet: where people can add the tag to some. */
  onOpenPayments: () => void
}
type Props = Actions & {
  /** They are the search part of the address (see readReportFilters). */
  filters: ReportFilters
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

export function TagReportRoute() {
  const { id: text } = useParams({ strict: false })
  const id = Number(text)
  const navigate = useNavigate()
  const filters = readReportFilters(useSearch({ strict: false }))
  const ruleOf = useRuleNames()
  const report = useTagReport(id, filters, ruleOf)
  const tags = useTags()
  const categories = useCategoryList()
  const debts = useDebts()
  const accounts = useAccounts()
  const people = usePeople()
  const actions = useTagActions()
  const queries = [report, tags, categories, debts, accounts, people]
  // A tag that was just deleted answers 404 while the page leaves: what is on screen stays.
  const failed = queries.find((q) => q.error && !q.data)?.error
  return (
    <TagReportPage
      filters={filters}
      data={
        report.data && tags.data && categories.data && debts.data && accounts.data && people.data
          ? {
              report: report.data,
              tags: tags.data,
              categories: categories.data.categories,
              debts: debts.data.debts,
              accounts: accounts.data,
              people: people.data,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onBack={() => void navigate({ to: '/reports' })}
      onFilters={(next) => void navigate({ to: '/reports/tags/$id', params: { id: String(id) }, search: next as never })}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { month: date.slice(0, 7), tag: id } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions', search: { month: 'all', tag: id } as never })}
      onSave={actions.save}
      onArchive={actions.archive}
      onDelete={actions.remove}
      onMakeRule={({ id: tag }) => void navigate({ to: '/rules/new', search: { tag } as never })}
    />
  )
}

// Designed in Storybook (Pages/Tag report); TagReportRoute connects it to the API.
export function TagReportPage({ data, error, onRetry, ...props }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <Report {...data} {...props} />
}

type ReportProps = Data & Actions & { filters: ReportFilters }

function Report({ report, tags, categories, debts, accounts, people, filters, onBack, onFilters, ...actions }: ReportProps) {
  const { onOpenPayment, onOpenPayments, ...tagActions } = actions
  const { tag, years, from, to, spent, back, count, parts, months, payments } = report
  const { t, i18n } = useTranslation()
  const views = useCategories(categories)
  const { sheet, show } = useTagSheet({ tags, ...tagActions, onGone: onBack })
  const color = tagColor(tag)
  const chosen = typeof filters.category === 'number' ? views.get(filters.category) : undefined
  useTint(chosen?.color ?? color)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  // A changed period keeps the category: "and what did we spend on food the year before?"
  const look = (period?: string) => onFilters({ period, category: filters.category })
  const year = yearOf(filters.period)
  const days = year ? undefined : daysOf(filters.period)
  const before = (
    <>
      <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onBack}>
        <ArrowLeftIcon aria-hidden />
        {t('reports.all')}
      </Button>
      <h2 className="text-4xl font-light tracking-tight text-balance wrap-anywhere md:text-5xl">{tag.name}</h2>
    </>
  )
  const change = (
    <Button type="button" variant="secondary" onClick={() => show(tag)}>
      <PencilIcon aria-hidden />
      {t('tags.change')}
    </Button>
  )

  if (years.length === 0) {
    return (
      <Columns side={<>{before}{change}</>}>
        <Panel>
          <p className="text-lg">{t('reports.nothing')}</p>
          <p className="mt-1 mb-6 max-w-2xl text-pretty text-muted-foreground">{t('reports.nothingHint')}</p>
          <Button onClick={onOpenPayments}>{t('reports.openPayments')}</Button>
        </Panel>
        {sheet}
      </Columns>
    )
  }

  const chosenParts = [
    filters.month && formatMonth(filters.month, i18n.language),
    chosen?.path ?? (filters.category === 'debts' ? t('nav.debts') : filters.category === 'none' ? t('transactions.noCategory') : undefined),
  ].filter(Boolean)
  const several = new Set(payments.map((x) => x.account)).size > 1

  return (
    <Columns
      still
      side={
        <>
          {before}
          <div className="flex w-full flex-col gap-4">
            <div role="group" aria-label={t('reports.period')} className="flex flex-wrap gap-2">
              <TogglePill pressed={!filters.period} onClick={() => look()}>
                {t('reports.wholeTime')}
              </TogglePill>
              {years.length > 1 &&
                years.map((value) => (
                  <TogglePill key={value} pressed={year === value} onClick={() => look(String(value))}>
                    {value}
                  </TogglePill>
                ))}
              <TogglePill pressed={!!days} onClick={() => look(days || !from ? undefined : periodOf(from, to!))}>
                {t('reports.otherDays')}
              </TogglePill>
            </div>
            {days && (
              <div className="grid w-full max-w-md grid-cols-2 gap-3">
                <DateField label={t('reports.from')} value={days.from} onValueChange={(day) => look(periodOf(day, days.to))} />
                <DateField label={t('reports.to')} value={days.to} onValueChange={(day) => look(periodOf(days.from, day))} />
              </div>
            )}
            {!days && from && (
              <p className="text-muted-foreground tabular-nums">{formatPeriod(from, to!, i18n.language)}</p>
            )}
          </div>
          <MoneyRing
            label={t('reports.byCategory')}
            period={filters.month ?? filters.period ?? 'all'}
            parts={parts}
            words={{
              whole: spent,
              title: filters.month ? formatMonth(filters.month, i18n.language) : t('reports.cost'),
              amount: spent - back,
              note: back > 0 ? t('reports.back', { spent: money(spent), back: money(back) }) : t('categories.payments', { count }),
              share: (percent) => t('reports.share', { percent }),
            }}
            categories={views}
            chosen={filters.category}
            onChoose={(category) => category !== 'savings' && onFilters({ ...filters, category })}
          />
          {months.length > 1 && (
            <MonthBars
              label={t('reports.byMonth')}
              months={months}
              color={chosen?.color ?? color}
              chosen={filters.month}
              onChoose={(month) => onFilters({ ...filters, month })}
            />
          )}
          {change}
        </>
      }
    >
      <Panel className="flex flex-col gap-4">
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4">
          <h3 aria-live="polite" className="text-xl font-medium tracking-tight wrap-anywhere">
            {chosenParts.join(' · ') || t('reports.payments')}
          </h3>
          {chosenParts.length > 0 && (
            <Button variant="ghost" className="-mr-4 max-md:-ml-4" onClick={() => onFilters({ period: filters.period })}>
              {t('transactions.showAll')}
            </Button>
          )}
        </div>
        {payments.length === 0 && <p className="text-muted-foreground">{t('reports.nothingThen')}</p>}
        {/* Another choice starts the list afresh. */}
        <div key={JSON.stringify(filters)}>
          <LongList items={payments} step={25}>
            {(payment) => {
              const { id, who, description, date, amount, fee, category, transfer, debt } = payment
              const account = several ? accounts.find((a) => a.id === payment.account) : undefined
              return (
                <li key={id}>
                  <ListRow
                    faint={!!transfer}
                    mark={
                      transfer ? (
                        <TransferMark />
                      ) : debt ? (
                        <DebtMark debt={debts.find((d) => d.id === debt.id)} />
                      ) : (
                        <CategoryMark category={category === undefined ? undefined : views.get(category)} />
                      )
                    }
                    title={paymentName(payment, t)}
                    detail={[
                      transfer && t('reports.notCounted'),
                      formatDate(date, i18n.language),
                      who && description,
                      account && accountName(account, people, t),
                      fee && t('imports.fee', { amount: money(fee) }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    end={
                      <span className={amount > 0 && !transfer ? 'text-positive' : undefined}>
                        {amount > 0 && !transfer && '+'}
                        {money(transfer ? Math.abs(amount) : amount)}
                      </span>
                    }
                    onClick={() => onOpenPayment(payment)}
                  />
                </li>
              )
            }}
          </LongList>
        </div>
      </Panel>
      {sheet}
    </Columns>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('app.loading')}>
      <Columns
        side={
          <>
            <Skeleton className="h-12 w-64" />
            <Skeleton className="h-10 w-72 max-w-full rounded-full" />
            <Skeleton className="size-32 rounded-full lg:size-72 lg:self-center" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          {['w-48', 'w-36', 'w-52', 'w-40'].map((width) => (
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
