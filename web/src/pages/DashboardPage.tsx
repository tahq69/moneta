import {
  ArrowRightIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  LandmarkIcon,
  RepeatIcon,
  SproutIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDashboard } from '@/api/dashboard'

import { AttentionList } from '@/components/AttentionList'
import { Columns } from '@/components/Columns'
import { ForecastRow } from '@/components/ForecastRow'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { AccountIcon, Mark } from '@/components/Mark'
import { MoneyRing, type RingPart, type RingWords } from '@/components/MoneyRing'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, groupOf, type Person, totals } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import type { Attention, DashboardData } from '@/lib/dashboard'
import { aheadOf } from '@/lib/debts'
import { type Forecast, type ForecastEvent, partOfEvent, partsAhead } from '@/lib/forecast'
import { formatMoney, formatMonth, formatShortDay } from '@/lib/format'
import { savingsAccounts } from '@/lib/savings'
import { monthInWords } from '@/lib/transactions'
import { useTint } from '@/lib/useTint'

const NEXT = 5 // payments that are shown; the page that looks ahead has all

type Data = DashboardData & { categories: Category[]; accounts: Account[]; people: Person[] }
type Actions = {
  /** The place where people can do something about it. */
  onOpenAttention: (item: Attention) => void
  onOpenForecast: () => void
  onOpenEvent: (event: ForecastEvent) => void
  /** The payments of the month, or of a part of it. */
  onOpenPayments: (part?: RingPart) => void
  onOpenRecurring: () => void
  onOpenDebts: () => void
  onOpenSavings: () => void
  onOpenAccounts: () => void
  onOpenImport: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The first page of the app, on the server. */
export function DashboardRoute() {
  const navigate = useNavigate()
  const dashboard = useDashboard()
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const error = [dashboard, categories, accounts, people].find((q) => q.error)?.error
  const open = (to: string, { params, search }: { params?: Record<string, string>; search?: Record<string, unknown> } = {}) =>
    void navigate({ to, params, search } as never)

  function openAttention(item: Attention) {
    switch (item.kind) {
      case 'below':
        return open('/forecast')
      case 'late':
        if (item.series) return open('/recurring/$id', { params: { id: String(item.series) } })
        return item.debt ? open('/debts/$id', { params: { id: String(item.debt) } }) : open('/recurring')
      case 'bank_ends':
      case 'bank_failed':
        return open('/settings/banks')
      case 'balance':
      case 'old':
        return open('/import')
      case 'unsorted':
        return open('/transactions', { search: { month: 'all', category: 'none' } })
      case 'transfers':
      case 'cash':
        return open('/transactions', { search: { month: 'all' } })
      case 'loan':
        return open('/debts')
      case 'price':
      case 'stopped':
      case 'recurring':
        return open('/recurring')
      case 'savings':
        return open('/savings')
      case 'rules':
        return open('/settings/rules')
    }
  }

  return (
    <DashboardPage
      data={
        dashboard.data && categories.data && accounts.data && people.data
          ? { ...dashboard.data, categories: categories.data.categories, accounts: accounts.data, people: people.data }
          : undefined
      }
      error={error?.message}
      onRetry={() => void Promise.all([dashboard.refetch(), categories.refetch(), accounts.refetch(), people.refetch()])}
      onOpenAttention={openAttention}
      onOpenForecast={() => open('/forecast')}
      onOpenEvent={({ series, debt }) => (series ? open('/recurring/$id', { params: { id: String(series) } }) : debt ? open('/debts/$id', { params: { id: String(debt) } }) : open('/recurring'))}
      onOpenPayments={(part) => {
        const month = dashboard.data?.month
        if (part === 'debts') return open('/transactions', { search: { month, kind: 'debt' } })
        if (part === 'savings') return open('/transactions', { search: { month, kind: 'transfer' } })
        return open('/transactions', { search: { month, category: part } })
      }}
      onOpenRecurring={() => open('/recurring')}
      onOpenDebts={() => open('/debts')}
      onOpenSavings={() => open('/savings')}
      onOpenAccounts={() => open('/accounts')}
      onOpenImport={() => open('/import')}
    />
  )
}

// Designed in Storybook (Pages/Dashboard); DashboardRoute connects it to the API.
export function DashboardPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  if (!data.month) return <Welcome {...actions} hasAccounts={data.accounts.length > 0} />
  return <Dashboard {...data} month={data.month} {...actions} />
}

function Dashboard({ month, ...props }: Data & { month: string } & Actions) {
  const { forecast, today, summary, attention, debts, savings, categories, accounts, people } = props
  const { t, i18n } = useTranslation()
  const views = useCategories(categories)
  // What is free is about the days ahead; the month is what already happened.
  const [view, setView] = useState<'ahead' | 'month'>(forecast ? 'ahead' : 'month')
  const [chosen, setChosen] = useState<RingPart>()
  const ahead = view === 'ahead' ? forecast : undefined
  const topOf = (id: number) => views.get(id)?.parent ?? id
  useTint(typeof chosen === 'number' ? views.get(chosen)?.color : chosen === 'savings' ? 'var(--series-savings)' : undefined)

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const { whole, parts } = ahead ? partsAhead(ahead, topOf) : { whole: summary.income, parts: summary.parts }
  const words: RingWords = ahead
    ? {
        whole,
        title: t(ahead.payday ? 'forecast.free' : 'forecast.freeMonth'),
        amount: ahead.free,
        note:
          ahead.free < 0
            ? t('forecast.notEnough')
            : t(ahead.payday ? 'forecast.ofWhole' : 'forecast.ofAll', {
                amount: money(whole),
                date: formatShortDay(ahead.payday ?? ahead.until, i18n.language),
              }),
        bad: ahead.free < 0,
        share: (percent) => t('forecast.share', { percent }),
      }
    : monthInWords(summary, t, i18n.language)

  function show(next: typeof view) {
    setView(next)
    setChosen(undefined)
  }

  return (
    <Columns
      still
      side={
        <>
          {forecast && (
            <div role="group" aria-label={t('dashboard.show')} className="-ml-1 flex flex-wrap gap-2 lg:ml-0 lg:self-center">
              <TogglePill pressed={view === 'ahead'} onClick={() => show('ahead')}>
                {t(forecast.payday ? 'dashboard.untilPayday' : 'dashboard.untilEnd')}
              </TogglePill>
              <TogglePill pressed={view === 'month'} onClick={() => show('month')}>
                {formatMonth(month, i18n.language)}
              </TogglePill>
            </div>
          )}
          <MoneyRing
            label={t(ahead ? 'forecast.ring' : 'summary.title')}
            // What is ahead comes after the month, so the ring turns forward to it and back again.
            period={ahead ? `${month}+` : month}
            parts={parts}
            words={words}
            categories={views}
            chosen={chosen}
            onChoose={setChosen}
          />
          <Button
            type="button"
            variant="secondary"
            className="lg:self-center"
            onClick={() => (ahead ? props.onOpenForecast() : props.onOpenPayments(chosen))}
          >
            {t(ahead ? 'forecast.open' : 'dashboard.openPayments')}
            <ArrowRightIcon aria-hidden />
          </Button>
        </>
      }
    >
      <Panel className="@container">
        <PanelSection title={t('attention.title')}>
          <div className="-mt-3">
            <AttentionList items={attention} today={today} accountOf={accountOf} onOpen={props.onOpenAttention} />
          </div>
        </PanelSection>
        {forecast ? (
          <ComingUp {...props} known={attention} forecast={forecast} chosen={ahead && chosen} topOf={topOf} />
        ) : (
          <PanelSection title={t('forecast.next')}>
            <p className="max-w-xl text-pretty text-muted-foreground">{t('forecast.unknown')}</p>
            <Button type="button" variant="secondary" className="mt-4" onClick={props.onOpenRecurring}>
              <RepeatIcon aria-hidden />
              {t('forecast.openRecurring')}
            </Button>
          </PanelSection>
        )}
        {/* Two short parts stand beside each other where there is room. */}
        <div className="mt-12 grid gap-x-10 gap-y-12 empty:hidden @lg:grid-cols-2">
          {debts.list.length > 0 && <Debts debts={debts} onOpen={props.onOpenDebts} />}
          {savingsAccounts(accounts).length > 0 && (
            <Savings {...savings} accounts={accounts} people={people} onOpen={props.onOpenSavings} />
          )}
        </div>
        <PanelSection title={<Way onClick={props.onOpenAccounts}>{t('accounts.everyday')}</Way>}>
          <BigAmount>{money(totals(accounts).everyday)}</BigAmount>
          <ul className="mt-3">
            {accounts
              .filter((a) => !a.archived && groupOf(a.type) === 'everyday')
              .map((account) => (
                <li key={account.id}>
                  <ListRow
                    mark={
                      <Mark>
                        <AccountIcon type={account.type} />
                      </Mark>
                    }
                    title={accountName(account, people, t)}
                    end={<span className={account.balance < 0 ? 'text-negative' : undefined}>{money(account.balance)}</span>}
                  />
                </li>
              ))}
          </ul>
        </PanelSection>
      </Panel>
    </Columns>
  )
}

/** A heading that leads to the page with all of it. */
function Way({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="-mx-3 -my-1.5 flex min-h-10 items-center gap-1.5 rounded-full px-3 py-1.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring"
    >
      {children}
      <ChevronRightIcon aria-hidden className="size-5 shrink-0" />
    </button>
  )
}

const BigAmount = ({ children }: { children: string }) => (
  <p className="-mt-4 text-3xl font-light tracking-tight tabular-nums">{children}</p>
)

type ComingProps = Pick<Data, 'categories' | 'debts'> &
  Pick<Actions, 'onOpenForecast' | 'onOpenEvent'> & {
    forecast: Forecast
    /** What stands above it already. */
    known: Attention[]
    /** A part of the ring: then everything in it, and only that. */
    chosen?: RingPart
    topOf: (category: number) => number
  }

/** The next payments. */
function ComingUp({ forecast, known, chosen, topOf, categories, debts, onOpenForecast, onOpenEvent }: ComingProps) {
  const { t } = useTranslation()
  const views = useCategories(categories)
  const { today, until, events, accounts } = forecast
  const counted = new Set(accounts.filter((a) => a.counted).map((a) => a.id))
  const shown = chosen
    ? events.filter((event) => event.date <= until && partOfEvent(event, counted, topOf) === chosen)
    : events.filter(({ late, series, debt }) => !late || !known.some((k) => k.kind === 'late' && k.series === series && k.debt === debt)).slice(0, NEXT)
  return (
    <PanelSection title={<Way onClick={onOpenForecast}>{t('forecast.next')}</Way>}>
      {shown.length > 0 ? (
        <ul className="-mt-3">
          {shown.map((event) => (
            <li key={event.key}>
              <ForecastRow event={event} today={today} categories={views} debts={debts.list} onOpen={() => onOpenEvent(event)} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="-mt-2 text-muted-foreground">{t('forecast.nothing')}</p>
      )}
    </PanelSection>
  )
}

function Debts({ debts, onOpen }: { debts: DashboardData['debts']; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const { list, free, monthly, progress } = debts
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const left = list.reduce((sum, debt) => sum + debt.left, 0)
  const ahead = progress ? aheadOf(progress) : 0
  // What is done, or else what comes first.
  const step = progress && (progress.steps.findLast((s) => s.done) ?? progress.steps[0])
  const Icon = ahead < 0 ? TriangleAlertIcon : CircleCheckIcon
  return (
    <div className="min-w-0">
      <PanelSection title={<Way onClick={onOpen}>{t('debts.now')}</Way>}>
        <BigAmount>{money(left)}</BigAmount>
        <div className="mt-2 flex flex-col gap-1 text-sm text-pretty text-muted-foreground">
          {left === 0 ? (
            <p>{t('debts.allPaid')}</p>
          ) : (
            <>
              <p>
                {t('debts.free')}: {free ? formatMonth(free, i18n.language) : t('debts.never')}
              </p>
              <p>{t('debts.aMonth', { amount: money(monthly) })}</p>
            </>
          )}
          {left > 0 && progress && (
            <p className="flex items-start gap-1.5">
              <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${ahead < 0 ? 'text-warning' : 'text-positive'}`} />
              {t(ahead > 0 ? 'debts.ahead' : ahead < 0 ? 'debts.behind' : 'debts.onPlan', { amount: money(Math.abs(ahead)) })}
            </p>
          )}
          {left > 0 && step && (
            <>
              <div aria-hidden className="mt-3 flex gap-1">
                {progress.steps.map(({ percent, done }) => (
                  <span key={percent} className={`h-2 flex-1 rounded-full ${done ? 'bg-primary' : 'bg-secondary'}`} />
                ))}
              </div>
              <p className="mt-1">
                {[t(`debts.steps.${step.percent}`), !step.done && step.month && formatMonth(step.month, i18n.language)]
                  .filter(Boolean)
                  .join(': ')}
              </p>
            </>
          )}
        </div>
      </PanelSection>
    </div>
  )
}

type SavingsProps = DashboardData['savings'] & { accounts: Account[]; people: Person[]; onOpen: () => void }

function Savings({ year, saved, accounts, people, onOpen }: SavingsProps) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  return (
    <div className="min-w-0">
      <PanelSection title={<Way onClick={onOpen}>{t('savings.now')}</Way>}>
        <BigAmount>{money(totals(accounts).savings)}</BigAmount>
        <p className="mt-2 text-sm text-muted-foreground">
          {t(saved < 0 ? 'savings.taken' : 'savings.saved', { year })}: {money(Math.abs(saved))}
        </p>
        <ul className="mt-4 flex flex-col gap-2 text-sm">
          {savingsAccounts(accounts).map((pot) => (
            <li key={pot.id} className="flex items-baseline justify-between gap-4">
              <span className="min-w-0 wrap-break-word">{accountName(pot, people, t)}</span>
              <span className="shrink-0 tabular-nums">{money(pot.balance)}</span>
            </li>
          ))}
        </ul>
      </PanelSection>
    </div>
  )
}

type WelcomeProps = Pick<Actions, 'onOpenImport' | 'onOpenAccounts'> & { hasAccounts: boolean }

/** Nothing was imported yet. */
function Welcome({ hasAccounts, onOpenImport, onOpenAccounts }: WelcomeProps) {
  const { t } = useTranslation()
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary">
          <SproutIcon aria-hidden className="size-9" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{t('dashboard.empty')}</EmptyTitle>
        <EmptyDescription className="text-base">{t('dashboard.emptyHint')}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onOpenImport}>{t('transactions.openImport')}</Button>
        {!hasAccounts && (
          <Button variant="secondary" onClick={onOpenAccounts}>
            <LandmarkIcon aria-hidden />
            {t('accounts.add')}
          </Button>
        )}
      </EmptyContent>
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
            <Skeleton className="h-10 w-64 rounded-full lg:self-center" />
            <Skeleton className="size-32 rounded-full lg:size-72 lg:self-center" />
            <Skeleton className="h-10 w-full lg:h-40" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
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
