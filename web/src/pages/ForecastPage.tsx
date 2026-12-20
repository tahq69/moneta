import { ArrowLeftIcon, RepeatIcon, SlidersHorizontalIcon } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDashboard, useForecastActions } from '@/api/dashboard'
import { useDebts } from '@/api/debts'

import { Columns } from '@/components/Columns'
import { ForecastAccountsSheet } from '@/components/ForecastAccountsSheet'
import { ForecastChart } from '@/components/ForecastChart'
import { ForecastRow } from '@/components/ForecastRow'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { AccountIcon, Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, type Person, personColor } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import {
  addDays,
  balancesOf,
  changeOf,
  daysBetween,
  type Forecast,
  type ForecastEvent,
  lowest,
  shortAccounts,
  type Span,
  SPANS,
} from '@/lib/forecast'
import { formatDate, formatInDays, formatMoney, formatMonth, formatShortDay } from '@/lib/format'
import { useTint } from '@/lib/useTint'

type Data = {
  /** Missing: there are no recurring payments, so nobody knows what comes. */
  forecast?: Forecast
  categories: Category[]
  debts: Debt[]
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onBack: () => void
  onOpenEvent: (event: ForecastEvent) => void
  onOpenRecurring: () => void
  /** Whether the money of an account is there to spend. */
  onCount: (account: number, counted: boolean) => Promise<unknown>
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

// Designed in Storybook (Pages/Look ahead). M8 connects it to the API and to its place in router.tsx.
/** The page that looks ahead, on the server. Reached from the dashboard. */
export function ForecastRoute() {
  const navigate = useNavigate()
  const dashboard = useDashboard()
  const categories = useCategoryList()
  const debts = useDebts()
  const accounts = useAccounts()
  const people = usePeople()
  const { count } = useForecastActions()
  const queries = [dashboard, categories, debts, accounts, people]
  const failed = queries.find((q) => q.error)?.error
  return (
    <ForecastPage
      data={
        dashboard.data && categories.data && debts.data && accounts.data && people.data
          ? {
              forecast: dashboard.data.forecast,
              categories: categories.data.categories,
              debts: debts.data.debts,
              accounts: accounts.data,
              people: people.data,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onBack={() => void navigate({ to: '/' })}
      onOpenEvent={({ series, debt }) =>
        void (series
          ? navigate({ to: '/recurring/$id', params: { id: String(series) } })
          : debt
            ? navigate({ to: '/debts/$id', params: { id: String(debt) } })
            : navigate({ to: '/recurring' }))
      }
      onOpenRecurring={() => void navigate({ to: '/recurring' })}
      onCount={count}
    />
  )
}

export function ForecastPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  if (!data.forecast) return <NothingKnown onOpenRecurring={actions.onOpenRecurring} />
  return <LookAhead {...data} forecast={data.forecast} {...actions} />
}

function LookAhead(props: Data & { forecast: Forecast } & Actions) {
  const { forecast, categories, debts, accounts, people, onBack, onOpenEvent, onCount } = props
  const { today, payday, free, until, events } = forecast
  const { t, i18n } = useTranslation()
  const views = useCategories(categories)
  const [days, setDays] = useState<Span>(30)
  const [only, setOnly] = useState<number>()
  const [choosing, setChoosing] = useState(false)

  const find = (id: number) => accounts.find((a) => a.id === id)
  const accountOf = (id: number) => {
    const account = find(id)
    return account ? accountName(account, people, t) : ''
  }
  // The one that was chosen may no longer be counted.
  const one = forecast.accounts.find((a) => a.id === only && a.counted)?.id
  const owner = one === undefined ? undefined : find(one)?.owner
  const color = typeof owner === 'number' ? personColor(owner) : undefined
  useTint(color)

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)
  const soon = (date: string) => formatShortDay(date, i18n.language)
  const own = new Set(forecast.accounts.filter((a) => (one === undefined ? a.counted : a.id === one)).map((a) => a.id))
  // Each line says what is left after it, like the statement of a bank.
  const now = forecast.accounts.reduce((sum, a) => sum + (own.has(a.id) ? a.balance : 0), 0)
  const lines = events
    .filter(({ date, account, to }) => date <= addDays(today, days) && (own.has(account) || (to !== undefined && own.has(to))))
    .reduce<{ event: ForecastEvent; left: number }[]>(
      (done, event) => [...done, { event, left: (done.at(-1)?.left ?? now) + changeOf(event, own) }],
      [],
    )
  const months = [...new Set(lines.map(({ event }) => event.date.slice(0, 7)))]
  const short = shortAccounts(forecast, days).filter((s) => one === undefined || s.account === one)

  return (
    <Columns
      still
      side={
        <>
          <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {t('nav.dashboard')}
          </Button>
          <div className="tabular-nums">
            <p className="text-muted-foreground">{t(payday ? 'forecast.free' : 'forecast.freeMonth')}</p>
            <p className={`text-5xl font-light tracking-tight md:text-6xl ${free < 0 ? 'text-negative' : ''}`}>{money(free)}</p>
            <p className="mt-2 max-w-md text-pretty text-muted-foreground">
              {payday
                ? t('forecast.paydayOn', { date: day(payday), days: formatInDays(daysBetween(today, payday), i18n.language) })
                : t('forecast.noPayday', { date: day(until) })}
            </p>
          </div>
          <div role="group" aria-label={t('forecast.howFar')} className="flex flex-wrap gap-2">
            {SPANS.map((span) => (
              <TogglePill key={span} pressed={days === span} onClick={() => setDays(span)}>
                {t('forecast.days', { count: span })}
              </TogglePill>
            ))}
          </div>
          <ForecastChart
            label={t('forecast.chart')}
            today={today}
            balances={balancesOf(forecast, SPANS[2], one)}
            days={days}
            paydays={events.filter((event) => event.payday).map((event) => event.date)}
            color={color ?? 'var(--series-1)'}
          />
        </>
      }
    >
      <Panel>
        {short.length > 0 && (
          <div className="mb-10 flex flex-col gap-3">
            {short.map(({ account, from, low }) => (
              <Message
                key={account}
                tone="warning"
                title={
                  from === today
                    ? t('attention.belowNow', { account: accountOf(account) })
                    : t('attention.below', { account: accountOf(account), date: soon(from) })
                }
              >
                {t('attention.belowHint', { amount: money(-low.amount), date: soon(low.date) })}
              </Message>
            ))}
          </div>
        )}
        <div>
          <PanelSection title={t('forecast.accounts')}>
            <ul className="-mt-3">
              {forecast.accounts.map(({ id, balance, counted }) => {
                const low = lowest(balancesOf(forecast, days, id))
                const falls = low.amount < balance && t('forecast.lowest', { amount: money(low.amount), date: soon(addDays(today, low.day)) })
                return (
                  <li key={id}>
                    <ListRow
                      mark={
                        <Mark>
                          <AccountIcon type={find(id)?.type ?? 'checking'} />
                        </Mark>
                      }
                      title={accountOf(id)}
                      detail={counted ? falls : t('forecast.notCounted')}
                      end={<span className={counted && balance < 0 ? 'text-negative' : undefined}>{money(balance)}</span>}
                      faint={!counted}
                      pressed={counted ? one === id : undefined}
                      onClick={counted ? () => setOnly(one === id ? undefined : id) : undefined}
                    />
                  </li>
                )
              })}
            </ul>
            <Button type="button" variant="ghost" className="mt-1 -ml-4" onClick={() => setChoosing(true)}>
              <SlidersHorizontalIcon aria-hidden />
              {t('forecast.choose')}
            </Button>
          </PanelSection>
          {months.map((month) => (
            <PanelSection key={month} title={formatMonth(month, i18n.language)}>
              <ul className="-mt-3">
                {lines
                  .filter(({ event }) => event.date.startsWith(month))
                  .map(({ event, left }) => (
                    <li key={event.key}>
                      <ForecastRow
                        event={event}
                        today={today}
                        categories={views}
                        debts={debts}
                        account={event.account === one ? undefined : accountOf(event.account)}
                        left={left}
                        onOpen={() => onOpenEvent(event)}
                      />
                    </li>
                  ))}
              </ul>
            </PanelSection>
          ))}
        </div>
        {lines.length === 0 && <p className="mt-10 text-muted-foreground">{t('forecast.nothing')}</p>}
        <p className="mt-8 max-w-xl text-sm text-pretty text-muted-foreground">{t('forecast.onlyKnown')}</p>
      </Panel>
      <ForecastAccountsSheet
        open={choosing}
        onClose={() => setChoosing(false)}
        accounts={forecast.accounts}
        accountOf={accountOf}
        onCount={onCount}
      />
    </Columns>
  )
}

/** Without recurring payments there is nothing to look ahead to. */
function NothingKnown({ onOpenRecurring }: Pick<Actions, 'onOpenRecurring'>) {
  const { t } = useTranslation()
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary">
          <RepeatIcon aria-hidden className="size-9" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{t('forecast.empty')}</EmptyTitle>
        <EmptyDescription className="text-base">{t('forecast.unknown')}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button onClick={onOpenRecurring}>{t('forecast.openRecurring')}</Button>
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
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-14 w-64" />
            <Skeleton className="h-10 w-72 rounded-full" />
            <Skeleton className="h-56 w-full" />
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
