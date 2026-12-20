import {
  BookmarkIcon,
  CalendarCheckIcon,
  ChevronRightIcon,
  FileUpIcon,
  FolderOpenIcon,
  HistoryIcon,
  type LucideIcon,
  ShieldAlertIcon,
  ShieldCheckIcon,
  SparklesIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useBackupActions, useBackups } from '@/api/backups'
import { BackupFolderSheet } from '@/components/BackupFolderSheet'
import { BackupSheet } from '@/components/BackupSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { LongList } from '@/components/LongList'
import { Mark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { PanelSection } from '@/components/PanelSection'
import { RestoringDialog } from '@/components/RestoringDialog'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { Spinner } from '@/components/ui/spinner'
import { type Backup, type BackupFolder, type BackupReason, type Contents, onlyHere, trouble } from '@/lib/backups'
import { onThisPc } from '@/lib/device'
import { formatDateTime, formatSize, formatWhen } from '@/lib/format'

const ICONS: Record<BackupReason, LucideIcon> = {
  auto: CalendarCheckIcon,
  manual: BookmarkIcon,
  'pre-update': SparklesIcon,
  'pre-restore': HistoryIcon,
}

type Data = {
  /** "2026-11-30" */
  today: string
  /** The newest first. */
  backups: Backup[]
  folder: BackupFolder
  folders: BackupFolder[]
  now: Contents
}
type Actions = {
  onCreate: () => Promise<unknown>
  onLook: (source: Backup | File) => Promise<Contents>
  /** Resolves when the budget is replaced. Nobody is logged in then. */
  onRestore: (source: Backup | File) => Promise<unknown>
  onLogIn: () => void
  onDownload: (backup: Backup) => void
  onDelete: (backup: Backup) => Promise<unknown>
  onFolder: (folder: BackupFolder) => Promise<unknown>
  onPickFolder: () => Promise<BackupFolder | undefined>
  /** Opens the folder in Windows. */
  onOpenFolder: () => void
}
type Props = Actions & {
  /** Undefined while it is being loaded. */
  data?: Data
  error?: string
  onRetry: () => void
  /** False on a phone: folders are chosen and opened on the computer. */
  here?: boolean
}

/** Settings → Backups on the server. */
export function BackupsRoute() {
  const backups = useBackups()
  const actions = useBackupActions()
  return <BackupsPage data={backups.data} error={backups.error?.message} onRetry={() => void backups.refetch()} {...actions} />
}

// Designed in Storybook (Pages/Backups); BackupsRoute connects it to the API.
export function BackupsPage({ data, error, onRetry, here = onThisPc(), ...actions }: Props) {
  const { t } = useTranslation()
  if (!error && data) return <Backups {...data} {...actions} here={here} />
  return (
    <PanelSection title={t('settings.backups')} description={t('backups.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          {['w-40', 'w-56', 'w-48', 'w-44'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width}`} />
            </div>
          ))}
        </div>
      )}
    </PanelSection>
  )
}

function Backups({ today, backups, folder, folders, now, here, ...actions }: Data & Actions & { here: boolean }) {
  const { t, i18n } = useTranslation()
  const [creating, setCreating] = useState(false)
  const [choice, setChoice] = useState({ open: false, times: 0 }) // of another folder
  // Stays while the sheet slides out. Without a backup the sheet asks for a file.
  const [sheet, setSheet] = useState<{ open: boolean; backup?: Backup; times: number }>({ open: false, times: 0 })
  const [restoring, setRestoring] = useState<'working' | 'done'>()
  const show = (backup?: Backup) => setSheet(({ times }) => ({ open: true, backup, times: times + 1 }))
  const close = () => setSheet((old) => ({ ...old, open: false }))
  const problem = trouble(backups, folder, today)
  const last = backups[0]
  const Shield = problem ? ShieldAlertIcon : ShieldCheckIcon

  async function create() {
    setCreating(true)
    await actions.onCreate().then(
      () => toast.success(t('backups.created')),
      (reason: Error) => toast.error(reason.message),
    )
    setCreating(false)
  }

  async function restore(source: Backup | File) {
    setRestoring('working')
    try {
      await actions.onRestore(source)
      close()
      setRestoring('done')
    } catch (reason) {
      setRestoring(undefined)
      toast.error((reason as Error).message)
    }
  }

  return (
    <>
      <PanelSection title={t('settings.backups')} description={t('backups.description')}>
        <div className="flex max-w-xl flex-col gap-6">
          <div className="flex items-center gap-4">
            <span
              aria-hidden
              className={`grid size-14 shrink-0 place-items-center rounded-full ${problem ? 'bg-warning-soft text-warning' : 'bg-positive-soft text-positive'}`}
            >
              <Shield className="size-7" strokeWidth={1.5} />
            </span>
            <div className="min-w-0">
              <p className="text-sm text-muted-foreground">{t('backups.last')}</p>
              <p className="text-xl first-letter:uppercase">
                {last ? formatWhen(last.at, today, i18n.language) : t('backups.none')}
              </p>
            </div>
          </div>
          {problem && (
            <Message tone="warning" title={t(`backups.problems.${problem}`)}>
              {t(`backups.problems.${problem}Hint`)}
            </Message>
          )}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={creating} onClick={() => void create()}>
              {creating && <Spinner aria-hidden />}
              {t('backups.create')}
            </Button>
            <Button type="button" variant="secondary" onClick={() => show()}>
              <FileUpIcon aria-hidden />
              {t('backups.fromFile')}
            </Button>
          </div>
        </div>
      </PanelSection>

      <PanelSection title={t('backups.where')}>
        <div className="flex max-w-xl flex-col items-start gap-4">
          <div>
            <p>{t(`backups.folders.${folder.kind}`)}</p>
            <p className="text-sm wrap-anywhere text-muted-foreground">{folder.path}</p>
          </div>
          {onlyHere(folder) && <Message title={t('backups.onlyHere')}>{t('backups.onlyHereHint')}</Message>}
          {here ? (
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => setChoice(({ times }) => ({ open: true, times: times + 1 }))}>
                {t('backups.change')}
              </Button>
              {!folder.missing && (
                <Button type="button" variant="ghost" onClick={actions.onOpenFolder}>
                  <FolderOpenIcon aria-hidden />
                  {t('computer.openFolder')}
                </Button>
              )}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">{t('backups.notOnPhone')}</p>
          )}
        </div>
      </PanelSection>

      {backups.length > 0 && (
        <PanelSection title={t('backups.list')} description={t('backups.kept')}>
          <div className="flex max-w-xl flex-col">
            <LongList items={backups} step={8}>
              {(backup) => {
                const Icon = ICONS[backup.reason]
                return (
                  <li key={backup.name}>
                    <ListRow
                      mark={
                        <Mark>
                          <Icon strokeWidth={1.5} />
                        </Mark>
                      }
                      title={formatDateTime(backup.at, i18n.language)}
                      detail={`${t(`backups.reasons.${backup.reason}`)} · ${formatSize(backup.size, i18n.language)}`}
                      end={<ChevronRightIcon aria-hidden className="size-5" />}
                      onClick={() => show(backup)}
                    />
                  </li>
                )
              }}
            </LongList>
          </div>
        </PanelSection>
      )}

      <BackupSheet
        key={`sheet ${sheet.times}`}
        open={sheet.open}
        backup={sheet.backup}
        onClose={close}
        now={now}
        onLook={actions.onLook}
        onRestore={(source) => void restore(source)}
        onDownload={actions.onDownload}
        onDelete={(backup) => {
          close()
          void actions.onDelete(backup).then(
            () => toast.success(t('backups.deleted')),
            (reason: Error) => toast.error(reason.message),
          )
        }}
      />
      <BackupFolderSheet
        key={`folder ${choice.times}`}
        open={choice.open}
        onClose={() => setChoice((old) => ({ ...old, open: false }))}
        folder={folder}
        folders={folders}
        onSave={async (next) => {
          await actions.onFolder(next)
          setChoice((old) => ({ ...old, open: false }))
          toast.success(t('backups.moved'))
        }}
        onPick={actions.onPickFolder}
      />
      <RestoringDialog
        state={restoring}
        onLogIn={() => {
          setRestoring(undefined)
          actions.onLogIn()
        }}
      />
    </>
  )
}
