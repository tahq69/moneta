import {
  CalendarClockIcon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  CircleMinusIcon,
  ClockAlertIcon,
  PlusIcon,
  RepeatIcon,
  SparklesIcon,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { cn } from 'cn'
import { type CSSProperties, type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { useCategoryList } from '@/api/categories'
import { useDebts } from '@/api/debts'
import { useSeriesActions, useSeriesOverview } from '@/api/series'
import { Columns } from '@/components/Columns'
import { DueCalendar } from '@/components/DueCalendar'
import { FadingText } from '@/components/FadingText'
import { FormSheet } from '@/components/FormSheet'
import { GrowingPanel } from '@/components/GrowingPanel'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { DebtMark, Mark, SeriesMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { MonthPicker } from '@/components/MonthPicker'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { type SeriesAnswer, SeriesNote } from '@/components/SeriesNote'
import { SeriesSheet } from '@/components/SeriesSheet'
import { SuggestionList } from '@/components/SuggestionList'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type Category, type CategoryView, useCategories } from '@/lib/categories'
import { type Debt, debtColor } from '@/lib/debts'
import { formatDate, formatDay, formatMoney, formatShortDay } from '@/lib/format'
import {
  type Due,
  isOpen,
  type NewSeries,
  type Series,
  type SeriesOverview,
  type Suggestion,
  sumsOf,
} from '@/lib/recurring'
import type { Done } from '@/lib/rules'
import { useCounted } from '@/lib/useCounted'
import { useTurn } from '@/lib/useTurn'

type Undoable = Pick<Done, 'undo'>

type Data = SeriesOverview & {
  categories: Category[]
  debts: Debt[]
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onMonth: (month: string) => void
  onOpen: (series: number) => void
  onOpenDebt: (debt: number) => void
  onOpenImport: () => void
  /** Made by hand. */
  onAdd: (fields: NewSeries) => Promise<unknown>
  onAccept: (suggestion: Suggestion) => Promise<Undoable>
  onDismiss: (suggestion: Suggestion) => Promise<Undoable>
  onAnswer: (series: Series, answer: SeriesAnswer) => Promise<Undoable>
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The page of recurring payments on the server: /recurring. */
export function RecurringRoute() {
  const navigate = useNavigate()
  const [month, setMonth] = useState<string>()
  const overview = useSeriesOverview(month)
  const actions = useSeriesActions()
  const categories = useCategoryList()
  const debts = useDebts()
  const accounts = useAccounts()
  const people = usePeople()
  const queries = [overview, categories, debts, accounts, people]
  const failed = queries.find((q) => q.error && !q.data)?.error
  return (
    <RecurringPage
      data={
        overview.data && categories.data && debts.data && accounts.data && people.data
          ? {
              ...overview.data,
              categories: categories.data.categories,
              debts: debts.data.debts,
              accounts: accounts.data,
              people: people.data,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onMonth={setMonth}
      onOpen={(id) => void navigate({ to: '/recurring/$id', params: { id: String(id) } })}
      onOpenDebt={(id) => void navigate({ to: '/debts/$id', params: { id: String(id) } })}
      onOpenImport={() => void navigate({ to: '/import' })}
      onAdd={actions.add}
      onAccept={actions.accept}
      onDismiss={actions.dismiss}
      onAnswer={actions.answer}
    />
  )
}

// Designed in Storybook (Pages/Recurring); RecurringRoute connects it to the API.
export function RecurringPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <Recurring {...data} {...actions} />
}

function Recurring({ onAdd, onAccept, onDismiss, onAnswer, ...props }: Data & Actions) {
  const { series, suggestions, categories, accounts, people, today } = props
  const { t } = useTranslation()
  const views = useCategories(categories)
  // Every opening starts afresh.
  const [sheet, setSheet] = useState({ open: false, time: 0 })
  const closeSheet = () => setSheet((s) => ({ ...s, open: false }))
  const [looking, setLooking] = useState(false)
  // Who begins answers all of them first; the month is there when they want it.
  const [starting, setStarting] = useState(series.length === 0)
  const accountOf = (id?: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }

  /** Does something, says so, and offers the way back. */
  async function change(act: () => Promise<Undoable>, text: string) {
    try {
      const { undo } = await act()
      const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
      toast.success(text, { id: 'recurring', action: { label: t('common.undo'), onClick: back } })
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }
  const add = () => setSheet(({ time }) => ({ open: true, time: time + 1 }))
  const found = (
    <SuggestionList
      suggestions={suggestions}
      categories={views}
      accountOf={accountOf}
      onAdd={(suggestion) => change(() => onAccept(suggestion), t('recurring.saved', { name: suggestion.name }))}
      onDismiss={(suggestion) => change(() => onDismiss(suggestion), t('recurring.dismissed', { name: suggestion.name }))}
    />
  )

  return (
    <>
      {series.length === 0 || (starting && suggestions.length > 0) ? (
        <Start
          found={suggestions.length > 0 && found}
          onAdd={add}
          onShow={series.length > 0 ? () => setStarting(false) : undefined}
          onOpenImport={props.onOpenImport}
        />
      ) : (
        <Month
          {...props}
          views={views}
          accountOf={accountOf}
          onAdd={add}
          onLook={() => setLooking(true)}
          onAnswer={(one, answer) =>
            change(() => onAnswer(one, answer), t(`recurring.answered.${answer}`, { name: one.name }))
          }
        />
      )}
      <FormSheet open={looking && series.length > 0 && !starting} onClose={() => setLooking(false)} title={t('recurring.suggestions')}>
        <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
          {suggestions.length > 0 ? (
            <>
              <p className="text-pretty text-muted-foreground">{t('recurring.suggestionsHint')}</p>
              {found}
            </>
          ) : (
            <Message tone="positive" title={t('recurring.suggestionsDone')}>
              {t('recurring.suggestionsDoneHint')}
            </Message>
          )}
        </div>
      </FormSheet>
      <SeriesSheet
        key={sheet.time}
        open={sheet.open}
        onClose={closeSheet}
        accounts={accounts}
        people={people}
        today={today}
        onSave={async (fields) => {
          await onAdd(fields)
          closeSheet()
          toast.success(t('recurring.saved', { name: fields.name }))
        }}
      />
    </>
  )
}

type MonthProps = Data &
  Pick<Actions, 'onMonth' | 'onOpen' | 'onOpenDebt'> & {
    views: Map<number, CategoryView>
    accountOf: (id?: number) => string
    onAdd: () => void
    onLook: () => void
    onAnswer: (series: Series, answer: SeriesAnswer) => Promise<unknown>
  }

/** What a month holds: first what is still to pay, then what came in and what is done. */
function Month(props: MonthProps) {
  const { month, months, today, dues, series, views, accountOf, onMonth, onAdd } = props
  const { t, i18n } = useTranslation()
  const [day, setDay] = useState<string>()
  const chosenIn = (which: string) => (day?.startsWith(which) ? day : undefined)
  const chosen = chosenIn(month)
  const { back, moving, leaving } = useTurn(month, dues)
  const here = new Set(dues.map((due) => due.series))
  const others = series.filter((s) => !s.ended && !here.has(s.id))
  const ended = series.filter((s) => s.ended)
  const colorOf = (due: Due) =>
    due.debt ? debtColor(due.debt) : due.category === undefined ? undefined : views.get(due.category)?.color

  return (
    <Columns
      still
      side={
        <>
          <div className="-ml-3">
            <MonthPicker value={month} months={months} onValueChange={onMonth} single />
          </div>
          <Sums month={month} dues={dues} />
          <DueCalendar month={month} today={today} dues={dues} colorOf={colorOf} chosen={day} onChoose={setDay} />
        </>
      }
    >
      <GrowingPanel page={month}>
        <div className="relative">
          {leaving && (
            <MonthList
              {...props}
              key={leaving.month}
              month={leaving.month}
              dues={leaving.value}
              chosen={chosenIn(leaving.month)}
              back={back}
              left
              onDay={setDay}
            />
          )}
          <MonthList {...props} key={month} chosen={chosen} back={back} entering={moving} onDay={setDay} />
        </div>
        {!chosen && (
          <div className="mt-10 flex flex-col items-start gap-1">
            <Fold title={t('recurring.otherMonths', { count: others.length })} count={others.length}>
              {others.map((one) => (
                <SeriesRow
                  key={one.id}
                  one={one}
                  detail={[
                    t(`recurring.every.${one.every}`),
                    one.change?.kind !== 'stopped' && t('recurring.nextOn', { date: formatDate(one.next, i18n.language) }),
                  ]}
                  {...props}
                />
              ))}
            </Fold>
            <Fold title={t('recurring.endedCount', { count: ended.length })} count={ended.length}>
              {ended.map((one) => (
                <SeriesRow
                  key={one.id}
                  one={one}
                  detail={[t('recurring.endedOn', { date: formatDate(one.ended!, i18n.language) }), accountOf(one.account)]}
                  {...props}
                />
              ))}
            </Fold>
            <Button type="button" variant="secondary" className="mt-4" onClick={onAdd}>
              <PlusIcon aria-hidden />
              {t('recurring.new')}
            </Button>
          </div>
        )}
      </GrowingPanel>
    </Columns>
  )
}

/** The sums of a month. With another one they count to their new place. */
function Sums({ month, dues }: Pick<MonthProps, 'month' | 'dues'>) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const out = sumsOf(dues, 'out')
  const income = sumsOf(dues, 'in')
  const over = out.open === 0
  const main = useCounted(over ? out.paid : out.open, month)
  const paid = useCounted(out.paid, month)
  const whole = useCounted(out.whole, month)
  const coming = useCounted(income.whole, month)
  return (
    <div className="w-full max-w-md tabular-nums">
      <div className="h-6">
        <FadingText text={t(over ? 'recurring.paid' : 'recurring.toPay')} className="text-muted-foreground" />
      </div>
      <p className="text-5xl font-light tracking-tight md:text-6xl">{money(main)}</p>
      {out.whole > 0 && (
        <>
          <div aria-hidden className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
            <div
              className="h-full rounded-full bg-primary transition-[width] duration-900 ease-[cubic-bezier(0.3,0.8,0.2,1)] motion-reduce:transition-none"
              style={{ width: `${(out.paid / out.whole) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {t(over ? 'recurring.allPaid' : 'recurring.paidOf', { paid: money(paid), whole: money(whole) })}
          </p>
        </>
      )}
      {income.whole > 0 && (
        <p className="mt-4">
          {t('recurring.comingIn')}: <span className="text-positive">+{money(coming)}</span>
          {income.open > 0 && income.paid > 0 && (
            <span className="block text-sm text-muted-foreground">
              {t('recurring.stillComes', { amount: money(income.open) })}
            </span>
          )}
        </p>
      )}
    </div>
  )
}

type MonthListProps = MonthProps & {
  chosen?: string
  onDay: (day?: string) => void
  back: boolean
  /** It comes in now: line after line, from the side the month is on. */
  entering?: boolean
  /** It is on its way out, under the new one. */
  left?: boolean
}

/** What needs an answer, and what is due in a month. */
function MonthList({ chosen, onDay, back, entering, left, ...props }: MonthListProps) {
  const { month, today, dues, series, suggestions, onLook, onAnswer } = props
  const { t, i18n } = useTranslation()
  const shown = (chosen ? dues.filter((due) => due.date === chosen) : dues).toSorted((a, b) => a.date.localeCompare(b.date))
  // What changed and what was found is about now, and not about the month people look back at.
  const now = month === today.slice(0, 7)
  const changed = now ? series.filter((s) => s.change) : []
  const found = now ? suggestions.length : 0
  const groups = [
    { title: 'toPay', list: shown.filter((due) => due.kind === 'out' && isOpen(due)) },
    { title: 'comingIn', list: shown.filter((due) => due.kind === 'in') },
    { title: 'paid', list: shown.filter((due) => due.kind === 'out' && !isOpen(due)) },
    { title: 'moved', list: shown.filter((due) => due.kind === 'move') },
  ].filter(({ list }) => list.length > 0)

  const enter = (turn: number, className?: string): Enter =>
    entering
      ? {
          className: cn(className, ENTER, back ? 'starting:-translate-x-10' : 'starting:translate-x-10'),
          // What is below the window needs no turn of its own.
          style: { transitionDelay: `${80 + Math.min(turn, 14) * 35}ms` },
        }
      : { className }
  const notes = changed.length + (found > 0 ? 1 : 0)
  // Whose turn it is: the notes, then each title with its lines.
  const turnOf = (group: number) => groups.slice(0, group).reduce((sum, { list }) => sum + list.length + 1, notes)

  return (
    <div
      inert={left}
      aria-hidden={left}
      className={cn(
        'transition-[translate,opacity] duration-200 ease-in motion-reduce:transition-none',
        left && ['absolute inset-x-0 top-0 opacity-0', back ? 'translate-x-6' : '-translate-x-6'],
      )}
    >
      {chosen ? (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
          <h2 aria-live="polite" className="text-xl font-medium tracking-tight">
            {formatDay(chosen, i18n.language)}
          </h2>
          <Button type="button" variant="ghost" className="-mx-4.5" onClick={() => onDay(undefined)}>
            {t('recurring.wholeMonth')}
          </Button>
        </div>
      ) : (
        notes > 0 && (
          <div className="mb-8 flex flex-col gap-3">
            {changed.map((one, i) => (
              <div key={one.id} {...enter(i)}>
                <SeriesNote series={one} named onAnswer={(answer) => onAnswer(one, answer)} />
              </div>
            ))}
            {found > 0 && (
              <div {...enter(changed.length)}>
                <ListRow
                  mark={
                    <Mark>
                      <SparklesIcon strokeWidth={1.5} />
                    </Mark>
                  }
                  title={t('recurring.suggested', { count: found })}
                  detail={t('recurring.suggestedHint')}
                  end={<ChevronRightIcon aria-hidden className="size-5" />}
                  onClick={onLook}
                />
              </div>
            )}
          </div>
        )
      )}
      <div>
        {groups.map(({ title, list }, group) => (
          <PanelSection
            key={title}
            title={<span {...enter(turnOf(group), 'block')}>{t(`recurring.${title}`)}</span>}
          >
            <ul className="-mt-3">
              {list.map((due, i) => (
                <DueRow key={due.key} due={due} enter={enter(turnOf(group) + 1 + i)} {...props} />
              ))}
            </ul>
          </PanelSection>
        ))}
      </div>
      {shown.length === 0 && <p {...enter(0, 'text-muted-foreground')}>{t('recurring.nothingDue')}</p>}
    </div>
  )
}

/** How a line comes in with another month. */
type Enter = { className?: string; style?: CSSProperties }
const ENTER =
  'transition-[translate,opacity] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none starting:opacity-0'

const STATES = {
  paid: [CircleCheckIcon, 'text-positive'],
  due: [CalendarClockIcon, ''],
  late: [ClockAlertIcon, 'text-warning'],
  skipped: [CircleMinusIcon, ''],
} as const

type RowProps = Pick<MonthProps, 'views' | 'accountOf' | 'debts' | 'onOpen' | 'onOpenDebt'>

function DueRow({ due, enter, views, accountOf, debts, onOpen, onOpenDebt }: RowProps & { due: Due; enter: Enter }) {
  const { t, i18n } = useTranslation()
  const { series, debt, name, kind, category, account, date, about, state, paid, payday } = due
  const [Icon, color] = STATES[state]
  const sign = kind === 'in' ? '+' : ''
  const amount = sign + formatMoney((paid ?? due).amount, i18n.language)
  const when = paid
    ? t(`recurring.done.${kind}`, { date: formatShortDay(paid.date, i18n.language) })
    : t(`recurring.states.${state}`, { date: formatShortDay(date, i18n.language) })
  return (
    <li {...enter}>
      <ListRow
        faint={state === 'skipped'}
        mark={
          debt ? (
            <DebtMark debt={debts.find((d) => d.id === debt)} />
          ) : (
            <SeriesMark kind={kind} category={category === undefined ? undefined : views.get(category)} />
          )
        }
        title={name}
        detail={
          <>
            <span className={`flex items-start gap-1.5 ${state === 'late' ? 'text-foreground' : ''}`}>
              <Icon aria-hidden className={`mt-0.5 size-4 shrink-0 ${color}`} />
              <span className="min-w-0">{[when, payday && t('recurring.payday')].filter(Boolean).join(' · ')}</span>
            </span>
            {account !== undefined && <span className="block">{accountOf(account)}</span>}
          </>
        }
        end={
          <span className={kind === 'in' && state !== 'skipped' ? 'text-positive' : undefined}>
            {about && !paid ? t('recurring.about', { amount }) : amount}
          </span>
        }
        onClick={() => (debt ? onOpenDebt(debt) : onOpen(series!))}
      />
    </li>
  )
}

type SeriesRowProps = Pick<MonthProps, 'views' | 'onOpen'> & { one: Series; detail: (string | false)[] }

function SeriesRow({ one, detail, views, onOpen }: SeriesRowProps) {
  const { i18n } = useTranslation()
  const { id, name, kind, category, amount, ended } = one
  return (
    <li>
      <ListRow
        faint={!!ended}
        mark={<SeriesMark kind={kind} category={category === undefined ? undefined : views.get(category)} />}
        title={name}
        detail={detail.filter(Boolean).join(' · ')}
        end={(kind === 'in' ? '+' : '') + formatMoney(amount, i18n.language)}
        onClick={() => onOpen(id)}
      />
    </li>
  )
}

/** What people seldom need, behind one line. */
function Fold({ title, count, children }: { title: string; count: number; children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (count === 0) return null
  return (
    <div className="w-full">
      <Button type="button" variant="ghost" className="-ml-4" aria-expanded={open} onClick={() => setOpen(!open)}>
        {title}
        <ChevronDownIcon aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </Button>
      {open && <ul>{children}</ul>}
    </div>
  )
}

type StartProps = {
  found: ReactNode
  onAdd: () => void
  /** There is something to show already. */
  onShow?: () => void
  onOpenImport: () => void
}

/** Nothing is followed yet. What Moneta found in the payments is the best way to begin. */
function Start({ found, onAdd, onShow, onOpenImport }: StartProps) {
  const { t } = useTranslation()
  const add = (variant: 'default' | 'secondary') => (
    <Button type="button" variant={variant} onClick={onAdd}>
      <PlusIcon aria-hidden />
      {t('recurring.new')}
    </Button>
  )
  if (!found) {
    return (
      <Empty>
        <EmptyHeader>
          <EmptyMedia className="size-24 rounded-full bg-secondary">
            <RepeatIcon aria-hidden className="size-9" strokeWidth={1.5} />
          </EmptyMedia>
          <EmptyTitle className="text-2xl">{t('recurring.empty')}</EmptyTitle>
          <EmptyDescription className="text-base">{t('recurring.emptyHint')}</EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          {add('default')}
          <Button type="button" variant="secondary" onClick={onOpenImport}>
            {t('transactions.openImport')}
          </Button>
        </EmptyContent>
      </Empty>
    )
  }
  return (
    <Columns
      side={
        <>
          <div>
            <p className="text-4xl font-light tracking-tight text-balance md:text-5xl">{t('recurring.start')}</p>
            <p className="mt-4 max-w-md text-lg text-pretty text-muted-foreground">{t('recurring.startHint')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {onShow && (
              <Button type="button" onClick={onShow}>
                {t('recurring.showMonth')}
              </Button>
            )}
            {add('secondary')}
          </div>
        </>
      }
    >
      <Panel>
        <PanelSection title={t('recurring.suggestions')}>{found}</PanelSection>
      </Panel>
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
            <Skeleton className="h-9 w-48" />
            <Skeleton className="h-14 w-64" />
            <Skeleton className="h-64 w-full max-w-md" />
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
