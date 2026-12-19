import {
  ArrowLeftIcon,
  CalendarClockIcon,
  CircleCheckIcon,
  CirclePlusIcon,
  ClockAlertIcon,
  FileDownIcon,
  type LucideIcon,
  PencilIcon,
  PlusIcon,
  SparklesIcon,
  TriangleAlertIcon,
} from 'lucide-react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useAccounts, usePeople } from '@/api/accounts'
import { useDebt, useDebtActions, useDebts } from '@/api/debts'
import { useRuleNames, useRules } from '@/api/rules'
import { BalanceChart } from '@/components/BalanceChart'
import { Columns } from '@/components/Columns'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DebtSheet } from '@/components/DebtSheet'
import { DebtYears } from '@/components/DebtYears'
import { InstalmentSheet } from '@/components/InstalmentSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { DebtMark, Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { Panel } from '@/components/Panel'
import { TogglePill } from '@/components/TogglePill'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, type Person } from '@/lib/accounts'
import {
  debtColor,
  type DebtDetails,
  type DebtFields,
  type Instalment,
  type InstalmentFields,
  type InstalmentState,
  isEndless,
  paidShare,
  partOf,
  scheduleMonths,
  totalOf,
  yearsOf,
} from '@/lib/debts'
import { formatDate, formatMoney, formatMonth, formatRate } from '@/lib/format'
import { describeRule, type Done, resultName, type Rule, ruleName } from '@/lib/rules'
import { moveMonth, type Transaction } from '@/lib/transactions'
import { useTint } from '@/lib/useTint'

type Undoable = Pick<Done, 'undo'>

type Data = DebtDetails & {
  /** "2026-03-05" */
  today: string
  accounts: Account[]
  people: Person[]
}
type Actions = {
  onBack: () => void
  onSave: (fields: DebtFields) => Promise<unknown>
  /** It is paid off, or after all not. */
  onClosed: (closed: boolean) => Promise<Undoable>
  /** Its payments are payments like any other again. */
  onDelete: () => Promise<Undoable>
  /** Without an old one it is new. */
  onSaveInstalment: (fields: InstalmentFields, old?: Instalment) => Promise<unknown>
  onDeleteInstalment: (instalment: Instalment) => Promise<Undoable>
  onClearSchedule: () => Promise<Undoable>
  /** To the page that brings a schedule in. */
  onImportSchedule: () => void
  onOpenPayment: (payment: Transaction) => void
  onOpenPayments: () => void
  onOpenRule: (rule: Rule) => void
  onMakeRule: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

/** The page of one debt on the server: /debts/$id. */
export function DebtRoute() {
  const { id: text } = useParams({ strict: false })
  const id = Number(text)
  const navigate = useNavigate()
  const ruleOf = useRuleNames()
  const debt = useDebt(id, ruleOf)
  const overview = useDebts()
  const rules = useRules()
  const accounts = useAccounts()
  const people = usePeople()
  const actions = useDebtActions()
  const queries = [debt, overview, rules, accounts, people]
  // A debt that was just deleted answers 404 while the page leaves: what is on screen stays.
  const failed = queries.find((q) => q.error && !q.data)?.error
  const back = () => void navigate({ to: '/debts' })
  return (
    <DebtPage
      data={
        debt.data && overview.data && rules.data && accounts.data && people.data
          ? {
              ...debt.data,
              rules: rules.data.filter((rule) => debt.data.rules.includes(rule.id)),
              today: overview.data.today,
              accounts: accounts.data,
              people: people.data,
            }
          : undefined
      }
      error={failed?.message}
      onRetry={() => void Promise.all(queries.map((q) => q.refetch()))}
      onBack={back}
      onSave={(fields) => actions.save(id, fields)}
      onClosed={(closed) => actions.setClosed(id, closed)}
      onDelete={() => actions.remove(id)}
      onSaveInstalment={(fields, old) => actions.saveInstalment(id, fields, old)}
      onDeleteInstalment={(instalment) => actions.deleteInstalment(id, instalment)}
      onClearSchedule={() => actions.clearSchedule(id)}
      onImportSchedule={() => void navigate({ to: '/debts/$id/schedule', params: { id: String(id) } })}
      onOpenPayment={({ date }) => void navigate({ to: '/transactions', search: { month: date.slice(0, 7), debt: id } as never })}
      onOpenPayments={() => void navigate({ to: '/transactions', search: { month: 'all', debt: id } as never })}
      onOpenRule={({ id: rule }) => void navigate({ to: '/rules/$id', params: { id: String(rule) } })}
      onMakeRule={() => void navigate({ to: '/rules/new', search: { debt: id } as never })}
    />
  )
}

// Designed in Storybook (Pages/Debt); DebtRoute connects it to the API.
export function DebtPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <OneDebt {...data} {...actions} />
}

const TABS = ['payments', 'schedule', 'rules'] as const

type Change = (act: () => Promise<Undoable>, text: string) => Promise<boolean>

function OneDebt(props: Data & Actions) {
  const { debt, today, onBack, onSave, onClosed, onDelete } = props
  const { t, i18n } = useTranslation()
  const [tab, setTab] = useState<(typeof TABS)[number]>('payments')
  // Every opening starts afresh.
  const [sheet, setSheet] = useState({ open: false, time: 0 })
  const close = () => setSheet((s) => ({ ...s, open: false }))
  useTint(debtColor(debt.id))
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)

  /** Does something, says so, and offers the way back. */
  const change: Change = async (act, text) => {
    try {
      const { undo } = await act()
      const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
      toast.success(text, { id: 'debt', action: { label: t('common.undo'), onClick: back } })
      return true
    } catch (problem) {
      toast.error((problem as Error).message)
      return false
    }
  }

  return (
    <Columns
      still
      side={
        <>
          <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {t('debts.all')}
          </Button>
          <div>
            <h2 className="text-4xl font-light tracking-tight text-balance wrap-break-word md:text-5xl">{debt.name}</h2>
            <p className="mt-3 text-muted-foreground wrap-anywhere">
              {[t(`debts.kinds.${debt.kind}`), debt.lender, debt.reference].filter(Boolean).join(' · ')}
            </p>
          </div>
          {debt.closed ? (
            <Message tone="positive" className="w-full" title={t('debts.closedOn', { date: day(debt.closed) })}>
              {debt.original && t('debts.closedText', { amount: money(debt.original) })}
            </Message>
          ) : (
            <Left {...debt} />
          )}
          {!debt.closed && isEndless(debt) && (
            <Message tone="warning" className="w-full" title={t('debts.endless')}>
              {t('debts.endlessHint')}
            </Message>
          )}
          <Facts {...debt} />
          <Button type="button" variant="secondary" onClick={() => setSheet(({ time }) => ({ open: true, time: time + 1 }))}>
            <PencilIcon aria-hidden />
            {t('debts.change')}
          </Button>
          {!debt.closed && <Chart {...props} />}
        </>
      }
    >
      <Panel className="flex flex-col gap-6">
        {debt.missing && (
          <Message tone="warning" title={t('debts.missing', { date: day(debt.missing) })}>
            {t('debts.missingHint')}
          </Message>
        )}
        <div role="group" aria-label={t('debts.show')} className="flex flex-wrap gap-2">
          {TABS.map((value) => (
            <TogglePill key={value} pressed={tab === value} onClick={() => setTab(value)}>
              {t(`debts.tabs.${value}`)}
            </TogglePill>
          ))}
        </div>
        {tab === 'payments' && <Payments {...props} />}
        {tab === 'schedule' && <Schedule {...props} change={change} />}
        {tab === 'rules' && <Rules {...props} />}
      </Panel>
      <DebtSheet
        key={sheet.time}
        open={sheet.open}
        onClose={close}
        debt={debt}
        today={today}
        onSave={async (fields) => {
          await onSave(fields)
          close()
          toast.success(t('debts.saved', { name: fields.name }))
        }}
        onClosed={(closed) => {
          close()
          void change(() => onClosed(closed), t(closed ? 'debts.closedNow' : 'debts.openNow', { name: debt.name }))
        }}
        onDelete={async () => {
          close()
          if (await change(onDelete, t('debts.deleted', { name: debt.name }))) onBack()
        }}
      />
    </Columns>
  )
}

/** The number people come for, and how much of the way is done. */
function Left(debt: Data['debt']) {
  const { t, i18n } = useTranslation()
  const share = paidShare(debt)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  return (
    <div className="w-full max-w-md tabular-nums">
      <p className="text-muted-foreground">{t('debts.leftToPay')}</p>
      <p className="text-5xl font-light tracking-tight md:text-6xl">{money(debt.left)}</p>
      {share !== undefined && (
        <>
          <div aria-hidden className="mt-4 h-2 overflow-hidden rounded-full bg-secondary">
            <div className="h-full rounded-full" style={{ width: `${share}%`, background: debtColor(debt.id) }} />
          </div>
          <p className="mt-2 text-sm text-muted-foreground">
            {t('debts.share', { percent: share, amount: money(debt.original!) })}
          </p>
        </>
      )}
    </div>
  )
}

function Facts({ rate, payment, next, free, lastInstalment, interest, closed }: Data['debt']) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const month = (value: string) => formatMonth(value, i18n.language)
  const facts = {
    rate: rate > 0 ? formatRate(rate, i18n.language) : t('debts.noInterest'),
    payment: !closed && money(payment),
    next: !closed && next && `${formatDate(next.date, i18n.language)} · ${money(next.amount)}`,
    free: !closed && (free ? month(free) : t('debts.never')),
    lastInstalment: !closed && lastInstalment && month(lastInstalment),
    interestYear: !closed && interest.total > 0 && money(interest.year),
    interestTotal: interest.total > 0 && (closed || interest.total !== interest.year) && money(interest.total),
  }
  return (
    <dl className="grid w-full max-w-md grid-cols-[auto_1fr] gap-x-6 gap-y-3 tabular-nums">
      {Object.entries(facts).map(
        ([fact, value]) =>
          value && (
            <div key={fact} className="contents">
              <dt className="text-muted-foreground">{t(`debts.facts.${fact}`)}</dt>
              <dd className="text-right">{value}</dd>
            </div>
          ),
      )}
    </dl>
  )
}

/** From the first payment to the end of the slower way: that of the plan, or that of the lender. */
function Chart({ debt, schedule, past, course, today }: Data) {
  const { t } = useTranslation()
  const now = today.slice(0, 7)
  const before = past.length ? past : [{ month: now, left: { [debt.id]: debt.left }, paid: 0, interest: 0 }]
  const own = [...before, ...course.months]
  const last = [own.at(-1)!.month, schedule.at(-1)?.date.slice(0, 7) ?? ''].toSorted().at(-1)!
  const months: string[] = []
  for (let month = own[0].month; month <= last; month = moveMonth(month, 1)) months.push(month)
  if (months.length < 2) return null

  const lender = scheduleMonths(schedule, months, debt.id)
  const gone = debt.free ? months.indexOf(debt.free) : -1
  return (
    <BalanceChart
      label={t('debts.chartOne')}
      months={months}
      now={before.length - 1}
      start={gone < 0 ? months.length - 1 : gone}
      name={t('debts.withPlan')}
      areas={[{ id: debt.id, name: debt.name, color: debtColor(debt.id), values: months.map((_, i) => own[i]?.left[debt.id] ?? 0) }]}
      other={lender && { name: t('debts.bySchedule'), values: lender.map(({ left }) => left[debt.id]) }}
    >
      <DebtYears years={yearsOf(own, lender)} other={lender && t('debts.byScheduleShort')} />
    </BalanceChart>
  )
}

const LATE = 5 // days that a payment may take

/** What was paid, the newest first, and which instalment each payment was for. */
function Payments({ payments, accounts, people, onOpenPayment, onOpenPayments }: Data & Actions) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)
  if (payments.length === 0) {
    return (
      <div>
        <p className="text-lg">{t('debts.noPayments')}</p>
        <p className="mt-1 mb-5 max-w-2xl text-pretty text-muted-foreground">{t('debts.noPaymentsHint')}</p>
        <Button type="button" onClick={onOpenPayments}>
          {t('debts.openPayments')}
        </Button>
      </div>
    )
  }
  return (
    <div>
      <LongList items={payments} step={12}>
        {({ transaction, due, extra }) => {
          const amount = Math.abs(transaction.amount)
          const interest = transaction.debt?.interest ?? 0
          const part = partOf(transaction)
          const late = !!due && Date.parse(transaction.date) - Date.parse(due) > LATE * 864e5
          const account = accounts.find((a) => a.id === transaction.account)
          const Icon = extra ? CirclePlusIcon : late ? ClockAlertIcon : CircleCheckIcon
          return (
            <li key={transaction.id}>
              <ListRow
                mark={
                  <Mark>
                    <Icon strokeWidth={1.5} className={late ? 'text-warning' : 'text-positive'} />
                  </Mark>
                }
                title={day(transaction.date)}
                detail={
                  <>
                    {[
                      part === 'both'
                        ? t('debts.split', { principal: money(amount - interest), interest: money(interest) })
                        : t(`debts.parts.${part}`),
                      extra && t('debts.extraPayment'),
                      late && t('debts.lateFor', { date: day(due) }),
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                    {account && <span className="block">{accountName(account, people, t)}</span>}
                  </>
                }
                end={money(amount)}
                onClick={() => onOpenPayment(transaction)}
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

const STATES: Partial<Record<InstalmentState, [icon: LucideIcon, color: string]>> = {
  done: [CircleCheckIcon, 'text-positive'],
  late: [ClockAlertIcon, 'text-warning'],
  part: [TriangleAlertIcon, 'text-warning'],
  missing: [TriangleAlertIcon, 'text-warning'],
}
const isOver = ({ state }: Instalment) => state === 'done' || state === 'late'

/** What the lender wants and when. What is paid is folded away: people look for what comes. */
function Schedule(props: Data & Actions & { change: Change }) {
  const { schedule, debt, today, change, onImportSchedule, onSaveInstalment, onDeleteInstalment, onClearSchedule } = props
  const { t } = useTranslation()
  const [showPast, setShowPast] = useState(false)
  const [sheet, setSheet] = useState<{ open: boolean; row?: Instalment; time: number }>({ open: false, time: 0 })
  const open = (row?: Instalment) => setSheet(({ time }) => ({ open: true, row, time: time + 1 }))
  const close = () => setSheet((s) => ({ ...s, open: false }))
  const over = schedule.filter(isOver)

  const line = (row: Instalment) => (
    <li key={row.id}>
      <InstalmentRow {...row} onClick={() => open(row)} />
    </li>
  )
  const add = (
    <Button type="button" variant="secondary" onClick={() => open()}>
      <PlusIcon aria-hidden />
      {t('schedule.add')}
    </Button>
  )
  const { row } = sheet
  const last = schedule.at(-1)

  return (
    <div>
      {last ? (
        <>
          {over.length > 0 && (
            <Button type="button" variant="ghost" className="mb-2 -ml-4" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
              {showPast ? t('schedule.hidePast') : t('schedule.showPast', { count: over.length })}
            </Button>
          )}
          {showPast && <ul>{over.map(line)}</ul>}
          <LongList items={schedule.filter((x) => !isOver(x))} step={12}>
            {line}
          </LongList>
          <div className="mt-6 flex flex-wrap gap-2">
            {add}
            <Button type="button" variant="ghost" onClick={onImportSchedule}>
              <FileDownIcon aria-hidden />
              {t('schedule.importAgain')}
            </Button>
            <ConfirmDialog
              title={t('schedule.clearTitle')}
              text={t('schedule.clearText')}
              action={t('schedule.clear')}
              onConfirm={() => void change(onClearSchedule, t('schedule.cleared'))}
            >
              <Button type="button" variant="ghost">
                {t('schedule.clear')}
              </Button>
            </ConfirmDialog>
          </div>
        </>
      ) : (
        <>
          <p className="text-lg">{t('schedule.empty')}</p>
          <p className="mt-1 mb-5 max-w-2xl text-pretty text-muted-foreground">{t('schedule.emptyHint')}</p>
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={onImportSchedule}>
              <FileDownIcon aria-hidden />
              {t('schedule.import')}
            </Button>
            {add}
          </div>
        </>
      )}
      <InstalmentSheet
        key={sheet.time}
        open={sheet.open}
        onClose={close}
        instalment={row}
        date={last ? sameDayNextMonth(last.date) : (debt.next?.date ?? today)}
        onSave={async (fields) => {
          await onSaveInstalment(fields, row)
          close()
          toast.success(t('schedule.saved'))
        }}
        onDelete={
          row &&
          (() => {
            close()
            void change(() => onDeleteInstalment(row), t('schedule.deleted'))
          })
        }
      />
    </div>
  )
}

/** In a shorter month it is the last day. */
function sameDayNextMonth(date: string) {
  const month = moveMonth(date.slice(0, 7), 1)
  const days = new Date(`${moveMonth(month, 1)}-01T00:00:00Z`).getTime() - new Date(`${month}-01T00:00:00Z`).getTime()
  const day = Math.min(days / 864e5, Number(date.slice(8, 10)))
  return `${month}-${String(day).padStart(2, '0')}`
}

function InstalmentRow({ onClick, ...row }: Instalment & { onClick: () => void }) {
  const { t, i18n } = useTranslation()
  const { state, principal, interest, fee, left, paid } = row
  const [Icon, color] = STATES[state] ?? [CalendarClockIcon, '']
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const parts = [
    t('debts.split', { principal: money(principal), interest: money(interest) }),
    fee > 0 && t('schedule.ofFee', { amount: money(fee) }),
  ]
  return (
    <ListRow
      mark={
        <Mark>
          <Icon strokeWidth={1.5} className={color} />
        </Mark>
      }
      title={formatDate(row.date, i18n.language)}
      detail={
        <>
          {state !== 'later' && state !== 'done' && (
            <span className="block text-foreground">
              {state === 'part' && paid
                ? t('schedule.partPaid', { paid: money(paid.amount), total: money(totalOf(row)) })
                : state === 'late' && paid
                  ? t('schedule.latePaid', { date: formatDate(paid.date, i18n.language) })
                  : t(`schedule.states.${state}`)}
            </span>
          )}
          {parts.filter(Boolean).join(' · ')}
        </>
      }
      end={
        <span className="block text-right">
          {money(totalOf(row))}
          <span className="block text-sm text-muted-foreground">{t('schedule.left', { amount: money(left) })}</span>
        </span>
      }
      onClick={onClick}
    />
  )
}

/** How payments find this debt by themselves. */
function Rules({ rules, debt, accounts, people, onOpenRule, onMakeRule }: Data & Actions) {
  const { t, i18n } = useTranslation()
  const accountOf = (id: number) => {
    const account = accounts.find((a) => a.id === id)
    return account ? accountName(account, people, t) : ''
  }
  const wording = { t, language: i18n.language, accountOf, debtOf: () => debt.name }
  return (
    <div>
      <p className="max-w-2xl text-pretty text-muted-foreground">{t(rules.length ? 'debts.rulesHint' : 'debts.noRules')}</p>
      <ul className="mt-3">
        {rules.map((rule) => (
          <li key={rule.id}>
            <ListRow
              mark={<DebtMark debt={rule.debt?.to === 'reference' ? undefined : debt} />}
              title={ruleName(rule, resultName(rule, () => undefined, wording), wording)}
              detail={[
                !rule.on && t('rules.off'),
                describeRule(rule, wording),
                rule.payments ? t('transactions.found', { count: rule.payments }) : t('rules.unused'),
              ]
                .filter(Boolean)
                .join(' · ')}
              onClick={() => onOpenRule(rule)}
            />
          </li>
        ))}
      </ul>
      <Button type="button" variant="secondary" className="mt-4" onClick={onMakeRule}>
        <SparklesIcon aria-hidden />
        {t('debts.makeRule')}
      </Button>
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
            <Skeleton className="h-5 w-48" />
            <Skeleton className="h-14 w-56" />
            <Skeleton className="h-40 w-full" />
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
