import { ArrowLeftRightIcon, CircleQuestionMarkIcon, ClipboardPasteIcon, FileDownIcon, FileTextIcon, LandmarkIcon, Table2Icon } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { BalanceCheck } from '@/components/BalanceCheck'
import { BatchSheet, UndoImport } from '@/components/BatchSheet'
import { ChoiceRow } from '@/components/ChoiceRow'
import { Columns } from '@/components/Columns'
import { FileField } from '@/components/FileField'
import { FormatEditor } from '@/components/FormatEditor'
import { FormError } from '@/components/FormError'
import { GrowingPanel } from '@/components/GrowingPanel'
import { ImportForm } from '@/components/ImportForm'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { AccountIcon, Mark } from '@/components/Mark'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { PasteSheet } from '@/components/PasteSheet'
import { Slide } from '@/components/Slide'
import { StatementLines } from '@/components/StatementLines'
import { StepTitle } from '@/components/StepTitle'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Account, type AccountFields, accountName, type Person, personColor } from '@/lib/accounts'
import { formatPeriod } from '@/lib/format'
import { type Batch, countOf, type Format, type FormatSettings, type Reading } from '@/lib/imports'
import { usePages } from '@/lib/usePages'
import { useTint } from '@/lib/useTint'

/** A file, or text that was copied from the bank's page. */
export type Source = File | string
/** How to read it: with a format or with settings that are not saved yet. Payments are compared with the account. */
export type How = { format?: number; settings?: FormatSettings; account?: number }

type Data = { batches: Batch[]; formats: Format[]; accounts: Account[]; people: Person[] }
type Actions = {
  /** Only looks at the file; nothing is saved. */
  onRead: (source: Source, how?: How) => Promise<Reading>
  onSaveFormat: (format: Pick<Format, 'name' | 'headers' | 'settings'>, old?: Format) => Promise<Format>
  onSaveAccount: (fields: AccountFields) => Promise<Account>
  onImport: (source: Source, how: { format: number; account: number }) => Promise<Batch>
  onUndo: (batch: Batch) => Promise<unknown>
  onOpenAccounts: () => void
  /** The payments without a category. */
  onOpenUnsorted: () => void
  /** The transfers of the batch. */
  onOpenTransfers: (batch: Batch) => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
}

// Designed in Storybook (Pages/Import). M2 connects it to the API and to its place in router.tsx.
export function ImportPage({ data, error, onRetry, ...actions }: Props) {
  if (error) return <LoadFailed message={error} onRetry={onRetry} />
  if (!data) return <Loading />
  return <Import {...data} {...actions} />
}

type Page = 'start' | 'which' | 'columns' | 'check' | 'done'

function Import({ batches, formats, accounts, people, ...actions }: Data & Actions) {
  const { t, i18n } = useTranslation()
  const { page, move, show } = usePages<Page>('start')
  const [source, setSource] = useState<Source>('')
  const [reading, setReading] = useState<Reading>()
  const [account, setAccount] = useState<Account>()
  const [batch, setBatch] = useState<Batch>()
  const owner = page === 'check' || page === 'done' ? account?.owner : undefined
  useTint(typeof owner === 'number' ? personColor(owner) : undefined)

  /** Reads a file and goes on to the page that fits what was found. */
  async function read(from: Source, how?: How) {
    const found = await actions.onRead(from, how)
    setSource(from)
    setReading(found)
    setAccount((old) => (how?.account ? old : accounts.find((a) => a.id === found.account?.id)))
    show(found.format ? 'check' : 'which')
  }

  async function undo(undone: Batch) {
    try {
      await actions.onUndo(undone)
      toast.success(t('imports.undone', { count: undone.added }))
      if (page !== 'start') show('start', -1)
    } catch (problem) {
      toast.error((problem as Error).message)
    }
  }

  const nameOf = (id: number) => {
    const found = accounts.find((a) => a.id === id)
    return found ? accountName(found, people, t) : ''
  }
  const several = (reading?.fits.length ?? 0) > 1
  const added = reading ? countOf(reading.lines, 'new') : 0
  const nothing = reading && countOf(reading.lines, 'known') ? 'imports.nothingNew' : 'imports.noPayments'
  const words: Record<Page, [title: string, text: ReactNode]> = {
    start: [t('imports.startTitle'), t('imports.startText')],
    which: several
      ? [t('imports.severalTitle'), t('imports.severalText')]
      : [t('imports.unknownTitle'), t('imports.unknownText')],
    columns: [t('imports.columnsTitle'), t('imports.columnsText')],
    check: [
      added ? t('imports.newPayments', { count: added }) : t(nothing),
      [reading?.fileName || t('imports.pasted'), reading?.format?.name].filter(Boolean).join(' · '),
    ],
    done: [
      t('imports.doneTitle', { count: batch?.added ?? 0 }),
      batch && (
        <>
          {nameOf(batch.account)}
          <br />
          {formatPeriod(batch.from, batch.to, i18n.language)}
        </>
      ),
    ],
  }
  const [title, text] = words[page]

  return (
    <Columns
      wide={page === 'columns'}
      side={
        <>
          <StepTitle page={page} move={move} title={title} text={text && <span className="wrap-anywhere">{text}</span>} />
          {page === 'start' && (
            <Slide key="start" move={move} order={2} className="w-full max-w-md">
              <Choose onRead={read} />
            </Slide>
          )}
          {page === 'check' && reading && (
            <Slide key="check" move={move} order={2} className="w-full max-w-md">
              <ImportForm
                reading={reading}
                account={account}
                accounts={accounts}
                people={people}
                onAccount={async (next) => {
                  setReading(await actions.onRead(source, { format: reading.format?.id, account: next.id }))
                  setAccount(next)
                }}
                onSaveAccount={actions.onSaveAccount}
                onColumns={() => show('columns')}
                onBack={() => show('start', -1)}
                onImport={async (to) => {
                  setBatch(await actions.onImport(source, { format: reading.format!.id, account: to.id }))
                  show('done')
                }}
              />
            </Slide>
          )}
        </>
      }
    >
      <GrowingPanel page={page}>
        <Slide key={page} move={move} order={page === 'start' ? 3 : 2}>
          {page === 'start' && <History batches={batches} nameOf={nameOf} accounts={accounts} onUndo={undo} />}
          {page === 'which' && reading && (
            <Which
              fits={several ? reading.fits : undefined}
              formats={formats}
              onFormat={(format) => read(source, { format: format.id })}
              onColumns={() => show('columns')}
              onBack={() => show('start', -1)}
            />
          )}
          {page === 'columns' && reading && (
            <FormatEditor
              start={reading}
              onRead={(settings) => actions.onRead(source, { settings, account: account?.id })}
              onSave={async (format) => {
                const saved = await actions.onSaveFormat(format, reading.format)
                await read(source, { format: saved.id, account: account?.id })
              }}
              onBack={() => show(reading.format ? 'check' : 'which', -1)}
            />
          )}
          {page === 'check' && reading && <StatementLines lines={reading.lines} />}
          {page === 'done' && batch && (
            <div className="flex flex-col gap-6">
              {batch.balance && <BalanceCheck {...batch.balance} />}
              <div>
                {!!batch.unsorted && (
                  <ChoiceRow
                    icon={<CircleQuestionMarkIcon />}
                    title={t('transactions.unsorted', { count: batch.unsorted })}
                    hint={t('imports.unsortedHint')}
                    onClick={actions.onOpenUnsorted}
                  />
                )}
                {!!batch.transfers && (
                  <ChoiceRow
                    icon={<ArrowLeftRightIcon />}
                    title={t('transfers.found', { count: batch.transfers })}
                    hint={t('transfers.foundHint')}
                    onClick={() => actions.onOpenTransfers(batch)}
                  />
                )}
                <ChoiceRow
                  icon={<FileDownIcon />}
                  title={t('imports.another')}
                  hint={t('imports.anotherHint')}
                  onClick={() => show('start', -1)}
                />
                <ChoiceRow
                  icon={<LandmarkIcon />}
                  title={t('imports.seeAccounts')}
                  hint={t('imports.seeAccountsHint')}
                  onClick={actions.onOpenAccounts}
                />
              </div>
              <UndoImport added={batch.added} onUndo={() => void undo(batch)} />
            </div>
          )}
        </Slide>
      </GrowingPanel>
    </Columns>
  )
}

/** Where every import begins: a file, or pasted text. */
function Choose({ onRead }: { onRead: (source: Source) => Promise<void> }) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [pasting, setPasting] = useState(false)

  async function choose(file: File) {
    setBusy(true)
    setError(undefined)
    try {
      await onRead(file)
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col gap-4">
      <FileField
        label={t('imports.file')}
        accept=".csv,.txt,.xls,.xlsx"
        file={undefined}
        onFileChange={(file) => void choose(file)}
      />
      <FormError message={error} />
      <div className="flex min-h-10 items-center">
        {busy ? (
          <p role="status" className="flex items-center gap-3">
            <Spinner aria-hidden />
            {t('imports.reading')}
          </p>
        ) : (
          <Button variant="ghost" className="-ml-3" onClick={() => setPasting(true)}>
            <ClipboardPasteIcon aria-hidden />
            {t('imports.paste')}
          </Button>
        )}
      </div>
      <PasteSheet
        open={pasting}
        onClose={() => setPasting(false)}
        onPaste={async (text) => {
          await onRead(text)
          setPasting(false)
        }}
      />
    </div>
  )
}

type HistoryProps = {
  batches: Batch[]
  accounts: Account[]
  nameOf: (account: number) => string
  onUndo: (batch: Batch) => Promise<void>
}

function History({ batches, accounts, nameOf, onUndo }: HistoryProps) {
  const { t, i18n } = useTranslation()
  // The import stays while the sheet slides out.
  const [sheet, setSheet] = useState<{ open: boolean; batch?: Batch }>({ open: false })
  const close = () => setSheet((s) => ({ ...s, open: false }))

  if (batches.length === 0) {
    return (
      <PanelSection title={t('imports.howTitle')}>
        <ol className="flex flex-col gap-5">
          {(['how1', 'how2', 'how3'] as const).map((step, i) => (
            <li key={step} className="flex items-center gap-4">
              <Mark>{i + 1}</Mark>
              <span className="text-pretty">{t(`imports.${step}`)}</span>
            </li>
          ))}
        </ol>
      </PanelSection>
    )
  }

  return (
    <PanelSection title={t('imports.history')}>
      <LongList items={batches} step={10}>
        {(batch) => {
          const account = accounts.find((a) => a.id === batch.account)
          const differs = batch.balance && batch.balance.statement !== batch.balance.moneta
          return (
            <li key={batch.id}>
              <ListRow
                mark={<Mark>{account ? <AccountIcon type={account.type} /> : <FileTextIcon strokeWidth={1.5} />}</Mark>}
                title={nameOf(batch.account)}
                detail={
                  <>
                    {formatPeriod(batch.from, batch.to, i18n.language)}
                    {differs && <span className="block text-warning">{t('imports.differs')}</span>}
                  </>
                }
                end={t('imports.payments', { count: batch.added })}
                onClick={() => setSheet({ open: true, batch })}
              />
            </li>
          )
        }}
      </LongList>
      {sheet.batch && (
        <BatchSheet
          open={sheet.open}
          onClose={close}
          batch={sheet.batch}
          account={nameOf(sheet.batch.account)}
          onUndo={() => {
            close()
            void onUndo(sheet.batch!)
          }}
        />
      )}
    </PanelSection>
  )
}

type WhichProps = {
  /** The formats that fit, when there are several. Otherwise none does. */
  fits?: Format[]
  formats: Format[]
  onFormat: (format: Format) => Promise<void>
  onColumns: () => void
  onBack: () => void
}

function Which({ fits, formats, onFormat, onColumns, onBack }: WhichProps) {
  const { t } = useTranslation()
  const columns = (
    <ChoiceRow
      icon={<Table2Icon />}
      title={t(fits ? 'imports.noneOfThese' : 'imports.showColumns')}
      hint={t('imports.showColumnsHint')}
      onClick={onColumns}
    />
  )
  return (
    <div className="flex flex-col gap-6">
      {!fits && columns}
      <div>
        {!fits && <h3 className="mb-2 text-muted-foreground">{t('imports.orReadAs')}</h3>}
        <ul>
          {(fits ?? formats).map((format) => (
            <li key={format.id}>
              <ListRow
                mark={
                  <Mark>
                    <FileTextIcon strokeWidth={1.5} />
                  </Mark>
                }
                title={format.name}
                detail={t(`formats.kinds.${format.kind}`)}
                onClick={() => void onFormat(format).catch((problem: Error) => toast.error(problem.message))}
              />
            </li>
          ))}
        </ul>
      </div>
      {fits && columns}
      <Button variant="ghost" className="-ml-3 self-start" onClick={onBack}>
        {t('common.back')}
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
            <StepTitle page="start" move={{ leaving: false }} title={t('imports.startTitle')} text={t('imports.startText')} />
            <Skeleton className="h-44 w-full max-w-md rounded-2xl" />
          </>
        }
      >
        <Panel className="flex flex-col gap-6">
          {['w-48', 'w-36', 'w-52'].map((width) => (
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
