import { ArrowLeftIcon, ChevronRightIcon, CircleHelpIcon, DownloadIcon, HistoryIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Columns } from '@/components/Columns'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { Mark, TaxMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { TaxGuideSheet } from '@/components/TaxGuideSheet'
import { TaxPaymentSheet } from '@/components/TaxPaymentSheet'
import { TaxPeople } from '@/components/TaxPeople'
import { TaxQuestionsSheet } from '@/components/TaxQuestionsSheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { YearPicker } from '@/components/YearPicker'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { formatDate, formatMoney, formatRate } from '@/lib/format'
import type { Done } from '@/lib/rules'
import { type CountedPayment, TAX_KINDS, type TaxChoice, type TaxPayment, type TaxReport } from '@/lib/tax'
import { useCounted } from '@/lib/useCounted'

type Undoable = Pick<Done, 'undo'>
type Data = { report: TaxReport; accounts: Account[]; people: Person[] }
type Actions = {
  onBack: () => void
  onYear: (year: number) => void
  onPerson: (person?: number) => void
  /** Says what these payments count as. */
  onChoose: (payments: number[], choice: TaxChoice) => Promise<Undoable>
  onOpenPayment: (payment: TaxPayment) => void
  /** Where people say which categories count. */
  onOpenCategories: () => void
}
type Props = Actions & {
  /** Only what is for this person. It is in the search part of the address. */
  person?: number
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

// Designed in Storybook (Pages/Tax refund). M12 connects it to the API and gives it a place in router.tsx.
export function TaxReportPage({ data, error, onRetry, ...props }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <Report {...data} {...props} />
}

function Report({ report, accounts, people, person, onBack, onYear, onPerson, onChoose, onOpenPayment, onOpenCategories }: Data & Actions & { person?: number }) {
  const { year, years, stage, limits, questions, file } = report
  const { t, i18n } = useTranslation()
  const [guide, setGuide] = useState(false)
  const [asking, setAsking] = useState(false)
  const [sheet, setSheet] = useState<{ open: boolean; payment?: CountedPayment; time: number }>({ open: false, time: 0 })
  const back = useCounted(report.back, String(year))
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const nameOf = (id: number) => people.find((p) => p.id === id)?.name
  const counted = report.people.reduce((sum, p) => sum + p.joint + p.savings, 0)
  // Somebody without anything in another year: then everybody is shown.
  const chosen = report.people.some((p) => p.person === person) ? person : undefined
  const shown = report.people.filter((p) => chosen === undefined || p.person === chosen)
  const payments = shown.flatMap((p) => p.payments).toSorted((a, b) => b.date.localeCompare(a.date))
  const earlier = shown.filter((p) => p.earlier > 0)
  const empty = report.people.length === 0

  async function choose(ids: number[], choice: TaxChoice) {
    const { undo } = await onChoose(ids, choice)
    toast.success(choice.kind === 'none' ? t('tax.savedNone') : t('tax.saved', { kind: t(`tax.kinds.${choice.kind}`), name: nameOf(choice.person!) }), {
      id: 'tax',
      action: { label: t('common.undo'), onClick: () => void undo().catch((problem: Error) => toast.error(problem.message)) },
    })
  }

  return (
    <Columns
      still
      side={
        <>
          <Button type="button" variant="ghost" className="-mb-2 -ml-4 lg:-mb-4" onClick={onBack}>
            <ArrowLeftIcon aria-hidden />
            {t('reports.all')}
          </Button>
          <div className="flex flex-col items-start gap-2">
            <h2 className="text-4xl font-light tracking-tight text-balance md:text-5xl">{t('tax.title')}</h2>
            <div className="-ml-2.5">
              <YearPicker value={year} years={years} onValueChange={onYear} />
            </div>
          </div>
          {!empty && (
            <div>
              <p className="text-muted-foreground">{t(stage === 'running' ? 'tax.backSoFar' : stage === 'late' ? 'tax.backLate' : 'tax.back')}</p>
              <p className="text-5xl font-light tracking-tight tabular-nums">{money(back)}</p>
              <p className="mt-2 max-w-md text-sm text-pretty text-muted-foreground">
                {t('tax.backNote', { rate: formatRate(limits.rate, i18n.language), amount: money(counted) })}
              </p>
            </div>
          )}
          <p className="max-w-md text-pretty">{t(`tax.stages.${stage}`, { year, next: year + 1 })}</p>
          {limits.year < year && (
            <Message tone="warning" title={t('tax.oldRules', { year })} className="max-w-md">
              {t('tax.oldRulesHint', { year: limits.year })}
            </Message>
          )}
          {!empty && <TaxPeople taxes={report.people} people={people} limits={limits} chosen={chosen} onChoose={onPerson} />}
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" onClick={() => setGuide(true)}>
              <CircleHelpIcon aria-hidden />
              {t('tax.guide')}
            </Button>
            {payments.length > 0 && (
              <Button asChild variant="secondary">
                <a href={file} download={`moneta-${year}.csv`}>
                  <DownloadIcon aria-hidden />
                  {t('tax.file')}
                </a>
              </Button>
            )}
          </div>
        </>
      }
    >
      <Panel>
        {questions.length > 0 && (
          <div className="mb-8">
            <ListRow
              mark={<Mark><CircleHelpIcon strokeWidth={1.5} /></Mark>}
              title={t('tax.asks', { count: questions.length })}
              detail={t('tax.asksHint')}
              end={<ChevronRightIcon aria-hidden className="size-5" />}
              onClick={() => setAsking(true)}
            />
          </div>
        )}
        {empty && (
          <div className="max-w-2xl">
            <p className="text-lg">{t('tax.empty', { year })}</p>
            <p className="mt-1 mb-6 text-pretty text-muted-foreground">{t('tax.emptyHint')}</p>
            <Button type="button" onClick={onOpenCategories}>{t('tax.openCategories')}</Button>
          </div>
        )}
        {chosen !== undefined && (
          <div className="mb-8 flex min-h-9 flex-wrap items-center justify-between gap-x-4">
            <p aria-live="polite" className="text-xl font-medium tracking-tight">{nameOf(chosen)}</p>
            <Button type="button" variant="ghost" className="-mr-4 max-md:-ml-4" onClick={() => onPerson()}>
              {t('tax.everybody')}
            </Button>
          </div>
        )}
        {TAX_KINDS.map((kind) => {
          const own = payments.filter((x) => x.kind === kind)
          if (own.length === 0) return null
          return (
            <PanelSection
              key={kind}
              title={
                <span className="flex items-center gap-4">
                  <TaxMark kind={kind} />
                  <span className="min-w-0 flex-1">{t(`tax.kinds.${kind}`)}</span>
                  <span className="tabular-nums">{money(own.reduce((sum, x) => sum + x.amount, 0))}</span>
                </span>
              }
            >
              <LongList key={`${year} ${chosen}`} items={own} step={8}>
                {(x) => {
                  const account = accounts.find((a) => a.id === x.account)
                  return (
                    <li key={x.id}>
                      <ListRow
                        title={x.who || x.description || t('transactions.noName')}
                        detail={[
                          chosen === undefined && nameOf(x.person),
                          formatDate(x.date, i18n.language),
                          x.who && x.description,
                          account && accountName(account, people, t),
                          x.amount < 0 && t('tax.cameBack'),
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                        end={money(x.amount)}
                        onClick={() => setSheet(({ time }) => ({ open: true, payment: x, time: time + 1 }))}
                      />
                    </li>
                  )
                }}
              </LongList>
            </PanelSection>
          )
        })}
        {earlier.length > 0 && (
          <PanelSection title={t('tax.earlier')} description={t('tax.earlierHint')}>
            <ul>
              {earlier.map((p) => (
                <li key={p.person}>
                  <ListRow mark={<Mark><HistoryIcon strokeWidth={1.5} /></Mark>} title={nameOf(p.person)} end={money(p.earlier)} />
                </li>
              ))}
            </ul>
          </PanelSection>
        )}
        {!empty && (
          <div className="mt-12">
            <p className="text-sm text-pretty text-muted-foreground">{t('tax.missing')}</p>
            <Button type="button" variant="ghost" className="mt-1 -ml-4" onClick={onOpenCategories}>
              {t('tax.openCategories')}
            </Button>
          </div>
        )}
      </Panel>
      <TaxGuideSheet open={guide} onClose={() => setGuide(false)} limits={limits} />
      <TaxQuestionsSheet open={asking} onClose={() => setAsking(false)} questions={questions} people={people} onAnswer={choose} />
      {sheet.payment && (
        <TaxPaymentSheet
          key={sheet.time}
          open={sheet.open}
          onClose={() => setSheet((old) => ({ ...old, open: false }))}
          payment={sheet.payment}
          choice={sheet.payment}
          people={people}
          onOpenPayment={() => onOpenPayment(sheet.payment!)}
          onSave={async (choice) => {
            await choose([sheet.payment!.id], choice)
            setSheet((old) => ({ ...old, open: false }))
          }}
        />
      )}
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
            <Skeleton className="h-14 w-48" />
            {['w-64', 'w-56'].map((width) => (
              <div key={width} className="flex items-center gap-4">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className={`h-5 ${width}`} />
              </div>
            ))}
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          {['w-48', 'w-36', 'w-52', 'w-40'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className={`h-5 ${width} max-w-[45%]`} />
              <Skeleton className="ml-auto h-5 w-20" />
            </div>
          ))}
        </Panel>
      </Columns>
    </div>
  )
}
