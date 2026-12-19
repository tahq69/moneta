import { ArrowLeftIcon, CircleCheckIcon, CircleDashedIcon, PencilIcon, SparklesIcon } from 'lucide-react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useRuleActions, useRuleNames } from '@/api/rules'
import { useSeriesActions, useSeriesDetails } from '@/api/series'

import { AmountChart } from '@/components/AmountChart'
import { Columns } from '@/components/Columns'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { Mark, SeriesMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { Panel } from '@/components/Panel'
import { RuleSheet } from '@/components/RuleSheet'
import { type SeriesAnswer, SeriesNote } from '@/components/SeriesNote'
import { SeriesSheet } from '@/components/SeriesSheet'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, useCategories } from '@/lib/categories'
import { formatDate, formatMoney } from '@/lib/format'
import { periodsOf, perYear, type SeriesDetails, type SeriesFields } from '@/lib/recurring'
import { describeRule, type Done, type Rule } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'
import { useTint } from '@/lib/useTint'

type Undoable = Pick<Done, 'undo'>

type Data = SeriesDetails & {
  categories: Category[]
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onBack: () => void
  onSave: (fields: SeriesFields) => Promise<unknown>
  /** It does not come any more, or after all it does. */
  onEnded: (ended: boolean) => Promise<Undoable>
  /** Its payments stay, only nothing holds them together any more. */
  onDelete: () => Promise<Undoable>
  onAnswer: (answer: SeriesAnswer) => Promise<Undoable>
  /** The one that should be here by now does not come this time. */
  onSkip: () => Promise<Undoable>
  onOpenPayment: (payment: Transaction) => void
  onOpenPayments: () => void
  onMakeRule: () => void
  onChangeRule: (rule: Rule) => void
  onToggleRule: (rule: Rule, on: boolean) => Promise<unknown>
  /** `clear`: the payments it found no longer belong to this. */
  onDeleteRule: (rule: Rule, clear: boolean) => Promise<Undoable>
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The page of one recurring payment on the server: /recurring/$id. */
export function SeriesRoute() {
  const { id: text } = useParams({ strict: false })
  const id = Number(text)
  const navigate = useNavigate()
  const ruleOf = useRuleNames()
  const series = useSeriesDetails(id, ruleOf)
  const categories = useCategoryList()
  const accounts = useAccounts()
  const people = usePeople()
  const actions = useSeriesActions()
  const ruleActions = useRuleActions()
  const queries = [series, categories, accounts, people]
  // One that was just deleted answers 404 while the page leaves: what is on screen stays.
  const failed = queries.find((q) => q.error && !q.data)?.error
  return (
    <SeriesPage
      data={
        series.data && categories.data && accounts.data && people.data
          ? { ...series.data, categories: categories.data.categories, accounts: accounts.data, people: people.data }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onBack={() => void navigate({ to: '/recurring' })}
      onSave={(fields) => actions.save(id, fields)}
      onEnded={(ended) => actions.setEnded(id, ended)}
      onDelete={() => actions.remove(id)}
      onAnswer={(answer) => actions.answer(series.data!.series, answer)}
      onSkip={() => actions.skip(id)}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { month: date.slice(0, 7), series: id } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions', search: { month: 'all', series: id } as never })}
      onMakeRule={() => void navigate({ to: '/rules/new', search: { series: id } as never })}
      onChangeRule={({ id: rule }) => void navigate({ to: '/rules/$id', params: { id: String(rule) } })}
      onToggleRule={ruleActions.toggle}
      onDeleteRule={ruleActions.remove}
    />
  )
}

// Designed in Storybook (Pages/Recurring payment); SeriesRoute connects it to the API.
export function SeriesPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <OneSeries {...data} {...actions} />
}

const TABS = ['payments', 'rules'] as const

type Change = (act: () => Promise<Undoable>, text: string) => Promise<boolean>

function OneSeries(props: Data & Actions) {
  const { series, today, categories, accounts, people, onBack, onSave, onEnded, onDelete, onAnswer, onSkip } = props
  const { name, kind, every, amount, varies, ended, missing, payday } = series
  const { t, i18n } = useTranslation()
  const views = useCategories(categories)
  const category = series.category === undefined ? undefined : views.get(series.category)
  const [tab, setTab] = useState<(typeof TABS)[number]>('payments')
  // Every opening starts afresh.
  const [sheet, setSheet] = useState({ open: false, time: 0 })
  const close = () => setSheet((s) => ({ ...s, open: false }))
  useTint(category?.color)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)
  const account = accounts.find((a) => a.id === series.account)
  const stopped = series.change?.kind === 'stopped'

  /** Does something, says so, and offers the way back. */
  const change: Change = async (act, text) => {
    try {
      const { undo } = await act()
      const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
      toast.success(text, { id: 'recurring', action: { label: t('common.undo'), onClick: back } })
      return true
    } catch (problem) {
      toast.error((problem as Error).message)
      return false
    }
  }

  const year = money(perYear(amount, every))
  const facts = {
    next: !ended && !stopped && day(series.next),
    last: series.last && `${day(series.last.date)} · ${money(series.last.amount)}`,
    // Once a year it is the same amount.
    year: !ended && every !== 'year' && (varies ? t('recurring.about', { amount: year }) : year),
    since: series.since && day(series.since),
    category: category?.path,
    account: account && accountName(account, people, t),
  }

  return (
    <Columns
      still
      side={
        <>
          <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {t('recurring.all')}
          </Button>
          <h2 className="text-4xl font-light tracking-tight text-balance wrap-break-word md:text-5xl">{name}</h2>
          <div className="tabular-nums">
            <p className="text-muted-foreground">{t(varies ? 'recurring.howMuchAbout' : `recurring.every.${every}`, { every: t(`recurring.every.${every}`) })}</p>
            <p className={`text-5xl font-light tracking-tight md:text-6xl ${kind === 'in' ? 'text-positive' : ''}`}>
              {kind === 'in' && '+'}
              {money(amount)}
            </p>
            {payday && <p className="mt-2 text-muted-foreground">{t('recurring.isPayday')}</p>}
          </div>
          {ended ? (
            <Message className="w-full" title={t('recurring.endedOn', { date: day(ended) })}>
              {t('recurring.endedHint')}
            </Message>
          ) : (
            <SeriesNote
              series={series}
              onAnswer={(answer) => change(() => onAnswer(answer), t(`recurring.answered.${answer}`, { name }))}
            />
          )}
          {missing && !ended && !stopped && (
            <Message tone="warning" className="w-full" title={t('recurring.missing', { date: day(missing) })}>
              <p>{t('recurring.missingHint')}</p>
              <Button
                type="button"
                variant="outline"
                className="mt-2"
                onClick={() => void change(onSkip, t('recurring.skipped', { name }))}
              >
                {t('recurring.skip')}
              </Button>
            </Message>
          )}
          <dl className="grid w-full max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-3 tabular-nums">
            {Object.entries(facts).map(
              ([fact, value]) =>
                value && (
                  <div key={fact} className="contents">
                    <dt className="text-muted-foreground">{t(`recurring.facts.${fact}`)}</dt>
                    <dd className="text-right wrap-anywhere">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          <Button type="button" variant="secondary" onClick={() => setSheet(({ time }) => ({ open: true, time: time + 1 }))}>
            <PencilIcon aria-hidden />
            {t('recurring.change')}
          </Button>
          <AmountChart
            payments={props.payments.map((x) => ({ date: x.date, amount: Math.abs(x.amount) })).toReversed()}
            expected={varies ? undefined : amount}
            color={category?.color ?? 'var(--muted-foreground)'}
          />
        </>
      }
    >
      <Panel className="flex flex-col gap-6">
        <div role="group" aria-label={t('debts.show')} className="flex flex-wrap gap-2">
          {TABS.map((value) => (
            <TogglePill key={value} pressed={tab === value} onClick={() => setTab(value)}>
              {t(`recurring.tabs.${value}`)}
            </TogglePill>
          ))}
        </div>
        {tab === 'payments' ? <Payments {...props} /> : <Rules {...props} change={change} />}
      </Panel>
      <SeriesSheet
        key={sheet.time}
        open={sheet.open}
        onClose={close}
        series={series}
        accounts={accounts}
        people={people}
        today={today}
        onSave={async (fields) => {
          await onSave(fields)
          close()
          toast.success(t('recurring.saved', { name: fields.name }))
        }}
        onEnded={(next) => {
          close()
          void change(() => onEnded(next), t(`recurring.answered.${next ? 'ended' : 'goesOn'}`, { name }))
        }}
        onDelete={async () => {
          close()
          if (await change(onDelete, t('recurring.deleted', { name }))) onBack()
        }}
      />
    </Columns>
  )
}

/** A payment, or a time when none came. */
type Item = { date: string; payment?: Transaction; before?: Transaction }

/** What came, the newest first. */
function Payments({ series, payments, accounts, people, onOpenPayment, onOpenPayments }: Data & Actions) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)
  if (payments.length === 0) {
    return (
      <div>
        <p className="text-lg">{t('recurring.noPayments')}</p>
        <p className="mt-1 max-w-2xl text-pretty text-muted-foreground">{t('recurring.noPaymentsHint')}</p>
      </div>
    )
  }
  const dates = payments.map((x) => x.date)
  const items: Item[] = [
    ...payments.map((payment, i) => ({ date: payment.date, payment, before: payments[i + 1] })),
    ...periodsOf(dates, series.every, 99).filter((p) => !p.paid),
  ].toSorted((a, b) => b.date.localeCompare(a.date))
  const several = new Set(payments.map((x) => x.account)).size > 1

  return (
    <div>
      <LongList items={items} step={12}>
        {({ date, payment, before }) => {
          if (!payment) {
            return (
              <li key={date}>
                <ListRow
                  faint
                  mark={
                    <Mark>
                      <CircleDashedIcon strokeWidth={1.5} />
                    </Mark>
                  }
                  title={t('recurring.gap')}
                  detail={t('recurring.gapHint', { date: day(date) })}
                />
              </li>
            )
          }
          const amount = Math.abs(payment.amount)
          const more = before && !series.varies ? amount - Math.abs(before.amount) : 0
          const account = several ? accounts.find((a) => a.id === payment.account) : undefined
          return (
            <li key={payment.id}>
              <ListRow
                mark={
                  <Mark>
                    <CircleCheckIcon strokeWidth={1.5} className="text-positive" />
                  </Mark>
                }
                title={day(date)}
                detail={
                  <>
                    {more !== 0 && (
                      <span className="block text-foreground">
                        {t(more > 0 ? 'recurring.more' : 'recurring.less', { amount: money(Math.abs(more)) })}
                      </span>
                    )}
                    {[payment.who, payment.description, account && accountName(account, people, t)].filter(Boolean).join(' · ')}
                  </>
                }
                end={money(amount)}
                onClick={() => onOpenPayment(payment)}
              />
            </li>
          )
        }}
      </LongList>
      <Button type="button" variant="ghost" className="mt-4 -ml-4 flex" onClick={onOpenPayments}>
        {t('debts.openPayments')}
      </Button>
    </div>
  )
}

/** How payments find their way here: one line for each way they are written in statements. */
function Rules({ rules, series, accounts, people, change, ...actions }: Data & Actions & { change: Change }) {
  const { t, i18n } = useTranslation()
  const [sheet, setSheet] = useState<{ open: boolean; rule?: Rule }>({ open: false })
  const close = () => setSheet((s) => ({ ...s, open: false }))
  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const wording = { t, language: i18n.language, accountOf, debtOf: () => '' }
  const current = sheet.rule && (rules.find((r) => r.id === sheet.rule!.id) ?? sheet.rule)
  return (
    <div>
      <p className="max-w-2xl text-pretty text-muted-foreground">{t(rules.length ? 'recurring.rulesHint' : 'recurring.noRules')}</p>
      <ul className="mt-3">
        {rules.map((rule) => (
          <li key={rule.id}>
            <ListRow
              mark={<SeriesMark />}
              title={rule.name || describeRule(rule, wording)}
              detail={[!rule.on && t('rules.off'), rule.payments ? t('transactions.found', { count: rule.payments }) : t('rules.unused')]
                .filter(Boolean)
                .join(' · ')}
              onClick={() => setSheet({ open: true, rule })}
            />
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="mt-4" onClick={actions.onMakeRule}>
        <SparklesIcon aria-hidden />
        {t(rules.length ? 'recurring.makeRule' : 'recurring.firstRule')}
      </Button>
      {current && (
        <RuleSheet
          open={sheet.open}
          onClose={close}
          rule={current}
          accountOf={accountOf}
          seriesOf={() => series.name}
          debts={[]}
          onToggle={(on) =>
            void actions.onToggleRule(current, on).catch((problem: Error) => toast.error(problem.message))
          }
          onChange={() => actions.onChangeRule(current)}
          onOpenPayments={actions.onOpenPayments}
          onDelete={(clear) => {
            close()
            void change(() => actions.onDeleteRule(current, clear), t('recurring.ruleDeleted'))
          }}
        />
      )}
    </div>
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
            <Skeleton className="h-14 w-56" />
            <Skeleton className="h-40 w-full" />
            <Skeleton className="h-36 w-full" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          <Skeleton className="h-10 w-72 max-w-full rounded-full" />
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
