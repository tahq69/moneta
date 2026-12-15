import { useTranslation } from 'react-i18next'

import { BalanceCheck } from '@/components/BalanceCheck'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet } from '@/components/FormSheet'
import { Button } from '@/components/ui/button'
import { formatDateTime, formatPeriod } from '@/lib/format'
import type { Batch } from '@/lib/imports'

type Props = {
  open: boolean
  onClose: () => void
  batch: Batch
  /** The name of the account it went to. */
  account: string
  onUndo: () => void
}

/** What one import brought, and the way to take it back. */
export function BatchSheet({ open, onClose, batch, account, onUndo }: Props) {
  const { t, i18n } = useTranslation()
  const facts = [
    ['account', account],
    ['period', formatPeriod(batch.from, batch.to, i18n.language)],
    ['file', batch.fileName],
    ['format', batch.format],
    ['importedAt', formatDateTime(batch.at, i18n.language)],
    ['added', batch.added],
    ['known', batch.known],
    ['skipped', batch.skipped],
  ] as const

  return (
    <FormSheet open={open} onClose={onClose} title={t('imports.batch')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-6 md:px-7">
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
          {facts.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{t(`imports.${name}`)}</dt>
              <dd className="text-right wrap-anywhere tabular-nums">{value}</dd>
            </div>
          ))}
        </dl>
        {batch.balance && <BalanceCheck {...batch.balance} />}
        <UndoImport added={batch.added} onUndo={onUndo} />
      </div>
    </FormSheet>
  )
}

/** Takes an import back, after asking. */
export function UndoImport({ added, onUndo }: { added: number; onUndo: () => void }) {
  const { t } = useTranslation()
  return (
    <ConfirmDialog
      title={t('imports.undoTitle')}
      text={t('imports.undoText', { count: added })}
      action={t('imports.undoConfirm')}
      onConfirm={onUndo}
    >
      <Button type="button" variant="destructive" className="self-start">
        {t('imports.undo')}
      </Button>
    </ConfirmDialog>
  )
}
