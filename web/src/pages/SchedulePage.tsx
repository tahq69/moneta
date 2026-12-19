import { ArrowLeftIcon, TriangleAlertIcon } from 'lucide-react'
import { useNavigate, useParams } from '@tanstack/react-router'
import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useDebtActions, useDebts } from '@/api/debts'
import { ColumnMapper } from '@/components/ColumnMapper'
import { Columns } from '@/components/Columns'
import { FormError } from '@/components/FormError'
import { GrowingPanel } from '@/components/GrowingPanel'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { PanelSection } from '@/components/PanelSection'
import { Slide } from '@/components/Slide'
import { type Source, SourceField } from '@/components/SourceField'
import { StepTitle } from '@/components/StepTitle'
import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import {
  type Debt,
  debtColor,
  missingScheduleRoles,
  SCHEDULE_ROLES,
  type ScheduleLine,
  type ScheduleReading,
  type ScheduleSettings,
} from '@/lib/debts'
import { formatDate, formatMoney, formatMonth, formatRate } from '@/lib/format'
import { usePages } from '@/lib/usePages'
import { useTint } from '@/lib/useTint'

type Actions = {
  /** Only looks at the file; nothing is saved. Without settings Moneta makes a guess. */
  onRead: (source: Source, settings?: ScheduleSettings) => Promise<ScheduleReading>
  /** The schedule takes the place of the old one, and the debt gets its balance, rate, payment and day. */
  onSave: (reading: ScheduleReading) => Promise<unknown>
  /** To the page of the debt; also after saving. */
  onBack: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  debt?: Debt
  error?: string
  onRetry: () => void
}

/**
 * The page that brings the schedule of a lender in: /debts/$id/schedule. The server keeps no file: what was chosen is
 * kept here and sent again when people save.
 */
export function ScheduleRoute() {
  const { id: text } = useParams({ strict: false })
  const id = Number(text)
  const navigate = useNavigate()
  const overview = useDebts()
  const actions = useDebtActions()
  const source = useRef<Source>(undefined)
  return (
    <SchedulePage
      debt={overview.data?.debts.find((d) => d.id === id)}
      error={overview.error?.message}
      onRetry={() => void overview.refetch()}
      onRead={async (next, settings) => {
        const reading = await actions.readSchedule(id, next, settings)
        source.current = next
        return reading
      }}
      onSave={async ({ settings }) => {
        if (source.current === undefined) throw new Error('No schedule was read')
        await actions.saveSchedule(id, source.current, settings)
      }}
      onBack={() => void navigate({ to: '/debts/$id', params: { id: String(id) } })}
    />
  )
}

// Designed in Storybook (Pages/Schedule); ScheduleRoute connects it to the API.
export function SchedulePage({ debt, error, onRetry, ...actions }: Props) {
  const { t } = useTranslation()
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!debt) {
    return (
      <div role="status" aria-label={t('app.loading')}>
        <Skeleton className="h-96 w-full rounded-3xl" />
      </div>
    )
  }
  return <ImportSchedule debt={debt} {...actions} />
}

const STEPS = ['how1', 'how2', 'how3'] as const

function ImportSchedule({ debt, onRead, onSave, onBack }: Actions & { debt: Debt }) {
  const { t } = useTranslation()
  const { page, move, show } = usePages<'start' | 'columns'>('start')
  const [file, setFile] = useState<{ source: Source; reading: ScheduleReading }>()
  useTint(debtColor(debt.id))
  const start = page === 'start'

  return (
    <Columns
      wide={!start}
      side={
        <>
          <Button
            type="button"
            variant="ghost"
            className="-mb-2 -ml-4 lg:-mb-4"
            onClick={() => (start ? onBack() : show('start', -1))}
          >
            <ArrowLeftIcon aria-hidden />
            {start ? debt.name : t('common.back')}
          </Button>
          <StepTitle
            page={page}
            move={move}
            title={t(start ? 'schedule.startTitle' : 'imports.columnsTitle')}
            text={t(start ? 'schedule.startText' : 'schedule.columnsText')}
          />
          {start && (
            <Slide key="start" move={move} order={2} className="w-full max-w-md">
              <SourceField
                label={t('schedule.file')}
                pasteLabel={t('schedule.pasteLabel')}
                pasteHint={t('schedule.pasteHint')}
                onRead={async (source) => {
                  setFile({ source, reading: await onRead(source) })
                  show('columns')
                }}
              />
            </Slide>
          )}
        </>
      }
    >
      <GrowingPanel page={page}>
        <Slide key={page} move={move} order={3}>
          {start || !file ? (
            <PanelSection title={t('schedule.howTitle')}>
              <ol className="flex flex-col gap-5">
                {STEPS.map((step, i) => (
                  <li key={step} className="flex items-center gap-4">
                    <Mark>{i + 1}</Mark>
                    <span className="min-w-0 flex-1 text-pretty">{t(`schedule.${step}`)}</span>
                  </li>
                ))}
              </ol>
            </PanelSection>
          ) : (
            <ScheduleEditor
              debt={debt}
              start={file.reading}
              onRead={(settings) => onRead(file.source, settings)}
              onSave={async (reading) => {
                await onSave(reading)
                toast.success(t('schedule.imported'))
                onBack()
              }}
            />
          )}
        </Slide>
      </GrowingPanel>
    </Columns>
  )
}

type EditorProps = {
  debt: Debt
  /** The file as it was read with a guess. */
  start: ScheduleReading
  onRead: (settings: ScheduleSettings) => Promise<ScheduleReading>
  onSave: (reading: ScheduleReading) => Promise<void>
}

/** What each column holds, what Moneta reads with it, and what the debt gets from it. */
function ScheduleEditor({ debt, start, onRead, onSave }: EditorProps) {
  const { t } = useTranslation()
  const [settings, setSettings] = useState(start.settings)
  const [reading, setReading] = useState(start)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  const asked = useRef(0)
  const missing = missingScheduleRoles(settings.columns)
  const { lines, terms } = reading
  const bad = lines.filter((line) => line.status === 'problem')
  const good = lines.filter((line) => line.status === 'good')
  const ready = missing.length === 0 && good.length > 0 && !!terms

  async function change(next: ScheduleSettings) {
    setSettings(next)
    setError(undefined)
    const question = ++asked.current
    try {
      const answer = await onRead(next)
      if (question !== asked.current) return // a later change is on its way
      setReading(answer)
      setSettings(answer.settings) // split in another way, the file has other columns
    } catch (problem) {
      if (question === asked.current) setError((problem as Error).message)
    }
  }
  async function save() {
    setPending(true)
    setError(undefined)
    try {
      await onSave(reading)
    } catch (problem) {
      setError((problem as Error).message)
      setPending(false)
    }
  }

  return (
    <form
      className="flex flex-col gap-10"
      onSubmit={(e) => {
        e.preventDefault()
        if (ready) void save()
      }}
    >
      <ColumnMapper
        settings={settings}
        onChange={(next) => void change(next)}
        cells={reading.cells}
        lines={lines}
        roles={SCHEDULE_ROLES.map((value) => ({ value, label: t(`schedule.roles.${value}`) }))}
        several={['ignore', 'fee']}
        spaces
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-16">
        <section className="flex flex-col gap-4">
          <h3 className="text-xl font-medium tracking-tight">{t('imports.result')}</h3>
          <div aria-live="polite" className="empty:hidden">
            {missing.length > 0 && (
              <Message title={t('imports.stillMissing')}>
                <ul className="list-disc pl-4">
                  {missing.map((what) => (
                    <li key={what}>{t(`schedule.missing.${what}`)}</li>
                  ))}
                </ul>
              </Message>
            )}
            {missing.length === 0 && bad.length > 0 && (
              <Message tone="warning" title={t('imports.problems', { count: bad.length })}>
                {t('schedule.problemsHint')}
              </Message>
            )}
          </div>
          {missing.length === 0 && (
            <div>
              <LongList items={[...bad, ...good]} step={6}>
                {(line) => (
                  <li key={line.line}>
                    <Line {...line} />
                  </li>
                )}
              </LongList>
            </div>
          )}
        </section>
        <section className="flex flex-col gap-6">
          <div>
            <h3 className="text-xl font-medium tracking-tight">{t('schedule.effect')}</h3>
            {ready && terms ? (
              <Terms debt={debt} terms={terms} count={good.length} />
            ) : (
              <p className="mt-1 text-pretty text-muted-foreground">{t('schedule.noEffect')}</p>
            )}
          </div>
          <FormError message={error} />
          {ready && (
            <SubmitButton pending={pending} className="self-start">
              {t('schedule.save')}
            </SubmitButton>
          )}
        </section>
      </div>
    </form>
  )
}

type TermsProps = { debt: Debt; terms: NonNullable<ScheduleReading['terms']>; count: number }

/** What the debt gets from the schedule, and what it has now where that is something else. */
function Terms({ debt, terms, count }: TermsProps) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const rate = (value: number) => formatRate(value, i18n.language)
  const day = (value: number) => t('debts.dayOf', { day: value })
  const facts = [
    ['balance', money(debt.left), money(terms.balance)],
    ['payment', money(debt.payment), money(terms.payment)],
    ['rate', rate(debt.rate), rate(terms.rate)],
    ['day', day(debt.day), day(terms.day)],
  ] as const
  return (
    <>
      <p className="mt-1 text-pretty text-muted-foreground">
        {t('schedule.count', { count })} {t('schedule.lastOne', { month: formatMonth(terms.last.slice(0, 7), i18n.language) })}
      </p>
      <dl className="mt-4 flex flex-col gap-3 tabular-nums">
        {facts.map(([fact, old, next]) => (
          <div key={fact} className="flex flex-wrap justify-between gap-x-4">
            <dt className="text-muted-foreground">{t(`schedule.gets.${fact}`)}</dt>
            <dd>
              {old !== next && <span className="mr-2 text-sm text-muted-foreground">{t('schedule.before', { value: old })}</span>}
              {next}
            </dd>
          </div>
        ))}
      </dl>
    </>
  )
}

function Line({ line, status, date, principal = 0, interest = 0, fee = 0, left, problem }: ScheduleLine) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  if (status === 'problem') {
    return (
      <ListRow
        mark={
          <Mark>
            <TriangleAlertIcon strokeWidth={1.5} className="text-warning" />
          </Mark>
        }
        title={t('imports.line', { line })}
        detail={problem}
      />
    )
  }
  const parts = [
    t('debts.split', { principal: money(principal), interest: money(interest) }),
    fee > 0 && t('schedule.ofFee', { amount: money(fee) }),
  ]
  return (
    <ListRow
      title={date && formatDate(date, i18n.language)}
      detail={parts.filter(Boolean).join(' · ')}
      end={
        <span className="block text-right">
          {money(principal + interest + fee)}
          {left !== undefined && (
            <span className="block text-sm text-muted-foreground">{t('schedule.left', { amount: money(left) })}</span>
          )}
        </span>
      }
    />
  )
}
