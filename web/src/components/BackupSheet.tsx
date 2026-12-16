import { DownloadIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FileField } from '@/components/FileField'
import { FormError } from '@/components/FormError'
import { FormSheet } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import type { Backup, Contents } from '@/lib/backups'
import { formatDate, formatDateTime, formatSize } from '@/lib/format'
import { useAnswer } from '@/lib/useAnswer'

type Props = {
  open: boolean
  onClose: () => void
  /** One from the list. Without it people choose a file. */
  backup?: Backup
  /** What Moneta has at this moment. */
  now: Contents
  /** Opens the backup and says what is in it. A file that is not one is refused with a reason. */
  onLook: (source: Backup | File) => Promise<Contents>
  onRestore: (source: Backup | File) => void
  onDownload: (backup: Backup) => void
  onDelete: (backup: Backup) => void
}

/** What a backup would bring back and what it would take away, before anything happens. */
export function BackupSheet({ open, onClose, backup, now, onLook, onRestore, onDownload, onDelete }: Props) {
  const { t, i18n } = useTranslation()
  const [file, setFile] = useState<{ chosen: File; number: number }>()
  const source = backup ?? file?.chosen
  // The same file can be chosen again after it was changed, so its name is not enough.
  const question = !open || !source ? undefined : (backup?.name ?? `file ${file?.number}`)
  const { answer, problem, waiting } = useAnswer(question, () => onLook(source!))
  const contents = waiting || problem ? undefined : answer
  const missing = contents ? now.payments - contents.payments : 0
  const count = (value: number) => new Intl.NumberFormat(i18n.language).format(value)

  return (
    <FormSheet open={open} onClose={onClose} title={t(backup ? 'backups.one' : 'backups.fromFile')}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        {backup ? (
          <p>
            {formatDateTime(backup.at, i18n.language)}
            <span className="block text-sm text-muted-foreground">
              {t(`backups.reasons.${backup.reason}`)} · {formatSize(backup.size, i18n.language)}
            </span>
          </p>
        ) : (
          <FileField
            label={t('wizard.restore.file')}
            accept=".db"
            file={file?.chosen}
            onFileChange={(chosen) => setFile((old) => ({ chosen, number: (old?.number ?? 0) + 1 }))}
          />
        )}
        {waiting && (
          <p role="status" className="flex items-center gap-3">
            <Spinner aria-hidden />
            {t('backups.looking')}
          </p>
        )}
        {!waiting && <FormError message={problem} />}
        {contents && (
          <>
            {contents.household !== now.household && (
              <Message tone="warning" title={t('backups.otherHousehold', { name: contents.household })}>
                {t('backups.otherHouseholdHint')}
              </Message>
            )}
            <table className="w-full">
              <thead>
                <tr className="border-b text-sm text-muted-foreground">
                  <td />
                  <th className="py-2 pl-4 text-right font-normal">{t('backups.inIt')}</th>
                  <th className="py-2 pl-4 text-right font-normal">{t('backups.now')}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {(
                  [
                    ['newest', contents.newest, now.newest],
                    ['payments', contents.payments, now.payments],
                    ['accounts', contents.accounts, now.accounts],
                  ] as const
                ).map(([name, ...values]) => (
                  <tr key={name} className="align-top">
                    <th className="py-2 text-left font-normal">{t(`backups.${name}`)}</th>
                    {values.map((value, i) => (
                      <td key={i} className="py-2 pl-4 text-right">
                        {typeof value === 'string' ? formatDate(value, i18n.language) : value === undefined ? '–' : count(value)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            {missing > 0 && <p className="text-pretty">{t('backups.missing', { count: missing })}</p>}
            <ConfirmDialog
              title={t('backups.restoreTitle')}
              text={t('backups.restoreText')}
              action={t('wizard.restore.submit')}
              onConfirm={() => onRestore(source!)}
            >
              <Button type="button" className="self-start">
                {t('backups.restore')}
              </Button>
            </ConfirmDialog>
          </>
        )}
        {backup && (
          <div className="mt-auto flex flex-wrap gap-2 border-t pt-5">
            <Button type="button" variant="secondary" onClick={() => onDownload(backup)}>
              <DownloadIcon aria-hidden />
              {t('backups.download')}
            </Button>
            <ConfirmDialog
              title={t('backups.deleteTitle')}
              text={t('backups.deleteText')}
              action={t('backups.delete')}
              onConfirm={() => onDelete(backup)}
            >
              <Button type="button" variant="destructive">
                {t('backups.delete')}
              </Button>
            </ConfirmDialog>
          </div>
        )}
      </div>
    </FormSheet>
  )
}
