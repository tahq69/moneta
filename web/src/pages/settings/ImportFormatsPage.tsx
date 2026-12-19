import { FileCog2Icon, FileDownIcon, FileTextIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'

import { useFormats, useImportActions } from '@/api/imports'
import { FormatSheet } from '@/components/FormatSheet'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { Mark } from '@/components/Mark'
import { PanelSection } from '@/components/PanelSection'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate } from '@/lib/format'
import type { Format } from '@/lib/imports'

type Props = {
  /** Undefined while they are being loaded. */
  formats?: Format[]
  error?: string
  onRetry: () => void
  onRename: (format: Format, name: string) => Promise<unknown>
  onReset: (format: Format) => Promise<unknown>
  onDelete: (format: Format) => Promise<unknown>
  onOpenImport: () => void
}

/** The statement formats of the household on the server. */
export function ImportFormats() {
  const formats = useFormats()
  const { renameFormat, resetFormat, deleteFormat } = useImportActions()
  const navigate = useNavigate()
  return (
    <ImportFormatsPage
      formats={formats.data}
      error={formats.error?.message}
      onRetry={() => void formats.refetch()}
      onRename={renameFormat}
      onReset={resetFormat}
      onDelete={deleteFormat}
      onOpenImport={() => void navigate({ to: '/import' })}
    />
  )
}

export function ImportFormatsPage({ formats, error, onRetry, onRename, onReset, onDelete, onOpenImport }: Props) {
  const { t, i18n } = useTranslation()
  // The format stays while the sheet slides out.
  const [sheet, setSheet] = useState<{ open: boolean; format?: Format }>({ open: false })
  const close = () => setSheet((s) => ({ ...s, open: false }))

  function finish(action: Promise<unknown>, message: string) {
    close()
    action.then(
      () => toast.success(message),
      (problem: Error) => toast.error(problem.message),
    )
  }

  const detail = (format: Format) =>
    [
      t(`formats.kinds.${format.kind}`),
      format.changed && t('formats.changedShort'),
      format.lastUsed && t('formats.lastUsed', { date: formatDate(format.lastUsed, i18n.language) }),
    ]
      .filter(Boolean)
      .join(' · ')

  return (
    <PanelSection title={t('settings.importProfiles')} description={t('formats.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : formats ? (
        <div className="max-w-xl">
          <ul>
            {formats.map((format) => (
              <li key={format.id}>
                <ListRow
                  mark={
                    <Mark>
                      {format.kind === 'own' ? <FileCog2Icon strokeWidth={1.5} /> : <FileTextIcon strokeWidth={1.5} />}
                    </Mark>
                  }
                  title={format.name}
                  detail={
                    <>
                      {detail(format)}
                      {format.newer && <span className="block text-foreground">{t('formats.newer')}</span>}
                    </>
                  }
                  onClick={() => setSheet({ open: true, format })}
                />
              </li>
            ))}
          </ul>
          <p className="mt-8 mb-4 text-pretty text-muted-foreground">{t('formats.addHint')}</p>
          <Button variant="secondary" onClick={onOpenImport}>
            <FileDownIcon aria-hidden />
            {t('formats.openImport')}
          </Button>
        </div>
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          {['w-40', 'w-32', 'w-48'].map((width) => (
            <div key={width} className="flex items-center gap-4">
              <Skeleton className="size-10 rounded-full" />
              <Skeleton className={`h-5 ${width}`} />
            </div>
          ))}
        </div>
      )}
      {sheet.format && (
        <FormatSheet
          key={sheet.format.id}
          open={sheet.open}
          onClose={close}
          format={sheet.format}
          onRename={async (name) => {
            await onRename(sheet.format!, name)
            close()
            toast.success(t('formats.saved', { name }))
          }}
          onReset={() => finish(onReset(sheet.format!), t('formats.resetDone', { name: sheet.format!.name }))}
          onDelete={() => finish(onDelete(sheet.format!), t('formats.deleted', { name: sheet.format!.name }))}
        />
      )}
    </PanelSection>
  )
}
