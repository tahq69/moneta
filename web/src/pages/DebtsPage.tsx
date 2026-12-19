import { ChevronDownIcon, CircleCheckIcon, CircleIcon, FileQuestionMarkIcon, HandCoinsIcon, PartyPopperIcon, PlusIcon } from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useDebtActions, useDebts } from '@/api/debts'
import { BalanceChart } from '@/components/BalanceChart'
import { Columns } from '@/components/Columns'
import { DebtSheet } from '@/components/DebtSheet'
import { DebtYears } from '@/components/DebtYears'
import { FormError } from '@/components/FormError'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { DebtMark, Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { OnceForm } from '@/components/OnceForm'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { PlanForm } from '@/components/PlanForm'
import { ProgressSheet } from '@/components/ProgressSheet'
import { Button } from '@/components/ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import {
  aheadOf,
  type Course,
  type Debt,
  debtColor,
  type DebtFields,
  type DebtsOverview,
  isEndless,
  type Once,
  type Payoff,
  type Plan,
  type Progress,
  savedBy,
  sumOf,
  timeName,
  type UnknownLoan,
  yearsOf,
} from '@/lib/debts'
import { formatDate, formatMoney, formatMonth, formatRate } from '@/lib/format'
import { moveMonth } from '@/lib/transactions'
import { useAnswer } from '@/lib/useAnswer'

type Actions = {
  /** What a plan would do; nothing is saved. */
  onPreview: (plan: Plan, once?: Once) => Promise<Payoff>
  onSavePlan: (plan: Plan) => Promise<unknown>
  onAdd: (fields: DebtFields) => Promise<unknown>
  onOpen: (debt: Debt) => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: DebtsOverview
  error?: string
  onRetry: () => void
}

/** The page of debts on the server. */
export function DebtsRoute() {
  const navigate = useNavigate()
  const debts = useDebts()
  const actions = useDebtActions()
  return (
    <DebtsPage
      data={debts.data}
      error={debts.error?.message}
      onRetry={() => void debts.refetch()}
      onPreview={actions.preview}
      onSavePlan={actions.savePlan}
      onAdd={actions.add}
      onOpen={({ id }) => void navigate({ to: '/debts/$id', params: { id: String(id) } })}
    />
  )
}

// Designed in Storybook (Pages/Debts); DebtsRoute connects it to the API.
export function DebtsPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <Debts {...data} {...actions} />
}

const samePlan = (a: Plan, b: Plan) =>
  a.strategy === b.strategy && a.extra === b.extra && (a.strategy !== 'one' || a.debt === b.debt)

function Debts({ onAdd, ...props }: DebtsOverview & Actions) {
  const { debts, unknown, today } = props
  const { t } = useTranslation()
  // Every opening starts afresh.
  const [sheet, setSheet] = useState<{ open: boolean; start?: UnknownLoan; time: number }>({ open: false, time: 0 })
  const add = (start?: UnknownLoan) => setSheet(({ time }) => ({ open: true, start, time: time + 1 }))
  const close = () => setSheet((s) => ({ ...s, open: false }))

  return (
    <>
      {debts.length === 0 ? (
        <NoDebts unknown={unknown} onAdd={add} />
      ) : debts.every((d) => d.closed) ? (
        <AllPaid {...props} onAdd={add} />
      ) : (
        <Payback {...props} onAdd={add} />
      )}
      <DebtSheet
        key={sheet.time}
        open={sheet.open}
        onClose={close}
        start={sheet.start}
        today={today}
        onSave={async (fields) => {
          await onAdd(fields)
          close()
          toast.success(t('debts.saved', { name: fields.name }))
        }}
      />
    </>
  )
}

type PartProps = DebtsOverview & Omit<Actions, 'onAdd'> & { onAdd: (start?: UnknownLoan) => void }

/** Everything about debts that are being paid: what is owed, until when, and what would make it shorter. */
function Payback(props: PartProps) {
  const { today, debts, plan: saved, payoff: known, past, progress, onPreview, onSavePlan } = props
  const { t, i18n } = useTranslation()
  const [draft, setDraft] = useState<Plan>()
  const [showMonths, setShowMonths] = useState(false)
  const plan = draft ?? saved
  const changed = !samePlan(plan, saved)
  const { answer, problem, waiting } = useAnswer(changed ? JSON.stringify(plan) : undefined, () => onPreview(plan))
  const payoff = (changed && answer) || known
  const { plan: course, baseline } = payoff

  const open = debts.filter((d) => !d.closed)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const month = (value: string) => formatMonth(value, i18n.language)
  const until = untilOf(course)
  const noteOf = (debt: Debt) => {
    const free = until(debt)
    return free ? t('debts.until', { month: month(free) }) : t('debts.noEnd')
  }

  // What the plan is worth, in words.
  const gain = savedBy(course, baseline)
  const better = gain && [
    gain.months > 0 && t('debts.earlier', { time: timeName(gain.months, t) }),
    gain.interest > 0 && t('debts.lessInterest', { amount: money(gain.interest) }),
  ]
  const worth = !course.free
    ? t('debts.neverHint')
    : !baseline.free
      ? t('debts.baselineNever')
      : better?.filter(Boolean).join(' ') || t('debts.sameAsUsual')

  // What was, and then both ways to the end of the slower one.
  const now = today.slice(0, 7)
  const before = past.length ? past : [{ month: now, left: Object.fromEntries(open.map((d) => [d.id, d.left])), paid: 0, interest: 0 }]
  const ahead = Math.max(course.months.length, baseline.months.length)
  const months = [...before.map((m) => m.month), ...Array.from({ length: ahead }, (_, i) => moveMonth(now, i + 1))]
  const along = ({ months: later }: Course, amount: (left: Record<number, number>) => number) =>
    [...before, ...later].map(({ left }) => amount(left))

  return (
    <Columns
      still
      side={
        <>
          <div className="tabular-nums">
            <p className="text-muted-foreground">{t('debts.now')}</p>
            <p className="text-5xl font-light tracking-tight md:text-6xl">{money(open.reduce((sum, d) => sum + d.left, 0))}</p>
          </div>
          <div aria-live="polite">
            <p className="text-muted-foreground">{t(changed ? 'debts.freeIfSaved' : 'debts.free')}</p>
            <p className="text-3xl font-light tracking-tight">{course.free ? month(course.free) : t('debts.never')}</p>
            <p className="mt-2 max-w-md text-pretty text-muted-foreground">{worth}</p>
          </div>
          {open.filter(isEndless).map((debt) => (
            <Message key={debt.id} tone="warning" className="w-full" title={t('debts.endlessOne', { name: debt.name })}>
              {t('debts.endlessHint')}
            </Message>
          ))}
          {progress && !changed && <Standing progress={progress} onOpen={() => setShowMonths(true)} />}
          <BalanceChart
            label={t('debts.chart')}
            months={months}
            now={before.length - 1}
            start={course.free ? Math.max(0, months.indexOf(course.free)) : months.length - 1}
            name={t(changed ? 'debts.withThis' : 'debts.withPlan')}
            areas={open
              .toSorted((a, b) => b.left - a.left)
              .map((debt) => ({
                id: debt.id,
                name: debt.name,
                color: debtColor(debt.id),
                values: along(course, (left) => left[debt.id] ?? 0),
                note: noteOf(debt),
              }))}
            other={{ name: t('debts.baseline'), values: along(baseline, sumOf) }}
          >
            <DebtYears years={yearsOf(course.months, baseline.months)} other={t('debts.baselineShort')} />
          </BalanceChart>
        </>
      }
    >
      <Panel>
        <DebtList {...props} until={until} />
        <PanelSection title={t('debts.plan')} description={t('debts.planHint')}>
          <PlanForm
            debts={open}
            plan={plan}
            onChange={setDraft}
            payoff={payoff}
            changed={changed}
            waiting={waiting}
            onSave={async () => {
              await onSavePlan(plan)
              setDraft(undefined)
              toast.success(t('debts.planSaved'))
            }}
            onReset={() => setDraft(undefined)}
          />
          <FormError message={problem} />
        </PanelSection>
        <PanelSection title={t('debts.once')}>
          <OnceForm
            plan={plan}
            course={course}
            from={moveMonth(now, 1)}
            onAsk={async (once) => (await onPreview(plan, once)).plan}
          />
        </PanelSection>
        {progress && (
          <PanelSection title={t('debts.way')}>
            <Way progress={progress} debts={debts} year={today.slice(0, 4)} />
          </PanelSection>
        )}
      </Panel>
      {progress && <ProgressSheet open={showMonths} onClose={() => setShowMonths(false)} progress={progress} />}
    </Columns>
  )
}

/** The month in which a plan is done with a debt. */
const untilOf =
  ({ months }: Course) =>
  ({ id }: Debt) =>
    months.find(({ left }) => !left[id])?.month

type ListProps = Pick<PartProps, 'debts' | 'unknown' | 'onAdd' | 'onOpen'> & {
  until?: (debt: Debt) => string | undefined
}

/** The debts, the next one to go first. Those that are paid off are folded away. */
function DebtList({ debts, unknown, onAdd, onOpen, until }: ListProps) {
  const { t, i18n } = useTranslation()
  const open = debts.filter((d) => !d.closed)
  const closed = debts.filter((d) => d.closed)
  const [showClosed, setShowClosed] = useState(open.length === 0)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const endOf = (debt: Debt) => until?.(debt) ?? '9999'

  return (
    <PanelSection title={t('debts.list')}>
      {unknown.map((loan) => (
        <ListRow
          key={loan.reference}
          mark={
            <Mark>
              <FileQuestionMarkIcon strokeWidth={1.5} />
            </Mark>
          }
          title={t('debts.unknown', { reference: loan.reference })}
          detail={[loan.lender, t('debts.unknownHint', { count: loan.payments })].join(' · ')}
          end={<PlusIcon aria-hidden className="size-5" />}
          onClick={() => onAdd(loan)}
        />
      ))}
      {open.length > 0 && (
        <ul>
          {open
            .toSorted((a, b) => endOf(a).localeCompare(endOf(b)) || a.left - b.left)
            .map((debt) => {
              const free = until?.(debt)
              const detail = [
                debt.rate > 0 ? formatRate(debt.rate, i18n.language) : t('debts.noInterest'),
                t('debts.aMonth', { amount: money(debt.payment) }),
                free ? t('debts.until', { month: formatMonth(free, i18n.language) }) : t('debts.noEnd'),
              ]
              return (
                <li key={debt.id}>
                  <ListRow
                    mark={<DebtMark debt={debt} />}
                    title={debt.name}
                    detail={
                      <>
                        {detail.join(' · ')}
                        {debt.missing && (
                          <span className="block text-foreground">
                            {t('debts.missing', { date: formatDate(debt.missing, i18n.language) })}
                          </span>
                        )}
                      </>
                    }
                    end={money(debt.left)}
                    onClick={() => onOpen(debt)}
                  />
                </li>
              )
            })}
        </ul>
      )}
      {closed.length > 0 && (
        <>
          <Button
            type="button"
            variant="ghost"
            className="mt-2 -ml-4"
            aria-expanded={showClosed}
            onClick={() => setShowClosed(!showClosed)}
          >
            {t('debts.closedCount', { count: closed.length })}
            <ChevronDownIcon aria-hidden className={`transition-transform ${showClosed ? 'rotate-180' : ''}`} />
          </Button>
          {showClosed && (
            <ul>
              {closed.map((debt) => (
                <li key={debt.id}>
                  <ListRow
                    mark={
                      <Mark>
                        <CircleCheckIcon strokeWidth={1.5} className="text-positive" />
                      </Mark>
                    }
                    title={debt.name}
                    detail={t('debts.closedOn', { date: formatDate(debt.closed!, i18n.language) })}
                    onClick={() => onOpen(debt)}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      <Button type="button" variant="secondary" className="mt-4 flex" onClick={() => onAdd()}>
        <PlusIcon aria-hidden />
        {t('debts.add')}
      </Button>
    </PanelSection>
  )
}

/** Whether less or more is owed than the plan wanted by now. */
function Standing({ progress, onOpen }: { progress: Progress; onOpen: () => void }) {
  const { t, i18n } = useTranslation()
  const ahead = aheadOf(progress)
  const days = Math.abs(progress.days ?? 0)
  const time =
    days >= 45
      ? timeName(Math.round(days / 30), t)
      : days >= 7
        ? t('debts.weeks', { count: Math.round(days / 7) })
        : undefined
  return (
    <Message
      className="w-full"
      tone={ahead > 0 ? 'positive' : ahead < 0 ? 'warning' : 'plain'}
      title={t(ahead > 0 ? 'debts.ahead' : ahead < 0 ? 'debts.behind' : 'debts.onPlan', {
        amount: formatMoney(Math.abs(ahead), i18n.language),
      })}
    >
      {ahead !== 0 && time && <p>{t(ahead > 0 ? 'debts.aheadTime' : 'debts.behindTime', { time })}</p>}
      <Button type="button" variant="outline" className="mt-2" onClick={onOpen}>
        {t('debts.byMonth')}
      </Button>
    </Message>
  )
}

type WayProps = { progress: Progress; debts: Debt[]; year: string }

/** The parts of the way that are done, when the next ones come, and what the debts cost. */
function Way({ progress, debts, year }: WayProps) {
  const { t, i18n } = useTranslation()
  const ofYear = debts.reduce((sum, d) => sum + d.interest.year, 0)
  const costs: [name: string, amount: number][] = [[t('debts.interestYear', { year }), ofYear]]
  // With a plan from this year both are often the same.
  if (progress.interest !== ofYear) {
    costs.push([t('debts.interestSince', { date: formatDate(progress.since, i18n.language) }), progress.interest])
  }
  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <ul className="flex flex-col gap-4">
        {progress.steps.map(({ percent, month, done }) => {
          const Icon = done ? CircleCheckIcon : CircleIcon
          return (
            <li key={percent} className="flex items-center gap-4">
              <Icon
                aria-hidden
                strokeWidth={1.5}
                className={`size-6 shrink-0 ${done ? 'text-positive' : 'text-muted-foreground'}`}
              />
              <span className="min-w-0 flex-1">
                {t(`debts.steps.${percent}`)}
                {done && <span className="sr-only"> · {t('debts.stepDone')}</span>}
              </span>
              {month && <span className="text-right text-muted-foreground">{formatMonth(month, i18n.language)}</span>}
            </li>
          )
        })}
      </ul>
      <dl className="flex flex-wrap gap-x-10 gap-y-4 tabular-nums">
        {costs.map(([name, amount]) => (
          <div key={name}>
            <dt className="text-muted-foreground">{name}</dt>
            <dd className="text-xl">{formatMoney(amount, i18n.language)}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function AllPaid(props: PartProps) {
  const { t } = useTranslation()
  return (
    <Columns
      side={
        <>
          <span className="grid size-16 place-items-center rounded-full bg-positive-soft text-positive">
            <PartyPopperIcon aria-hidden className="size-7" strokeWidth={1.5} />
          </span>
          <div>
            <p className="text-4xl font-light tracking-tight text-balance md:text-5xl">{t('debts.allPaid')}</p>
            <p className="mt-4 max-w-md text-lg text-pretty text-muted-foreground">{t('debts.allPaidHint')}</p>
          </div>
        </>
      }
    >
      <Panel>
        <DebtList {...props} />
      </Panel>
    </Columns>
  )
}

/** A loan in the payments is the best way to begin: its lender and number are filled in. */
function NoDebts({ unknown, onAdd }: Pick<PartProps, 'unknown' | 'onAdd'>) {
  const { t } = useTranslation()
  return (
    <Empty>
      <EmptyHeader>
        <EmptyMedia className="size-24 rounded-full bg-secondary">
          <HandCoinsIcon aria-hidden className="size-9" strokeWidth={1.5} />
        </EmptyMedia>
        <EmptyTitle className="text-2xl">{t('debts.empty')}</EmptyTitle>
        <EmptyDescription className="text-base">{t('debts.emptyHint')}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        {unknown.map((loan) => (
          <Button key={loan.reference} variant="secondary" onClick={() => onAdd(loan)}>
            <FileQuestionMarkIcon aria-hidden />
            {t('debts.unknown', { reference: loan.reference })}
          </Button>
        ))}
        <Button onClick={() => onAdd()}>
          <PlusIcon aria-hidden />
          {t('debts.add')}
        </Button>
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
            <Skeleton className="h-10 w-52" />
            <Skeleton className="h-56 w-full" />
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
