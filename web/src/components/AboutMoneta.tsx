import { SparklesIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useSession } from '@/api/session'
import { useCheckForUpdate, useInstallUpdate, useUpdate } from '@/api/update'
import { FormError } from '@/components/FormError'
import { PanelSection } from '@/components/PanelSection'
import { UpdatingDialog } from '@/components/UpdatingDialog'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { formatDateTime } from '@/lib/format'

type Props = {
  /** Opens what every version brought. */
  onNews?: () => void
}

/** Which version runs, and whether there is a newer one. */
export function AboutMoneta({ onNews }: Props) {
  const { t, i18n } = useTranslation()
  const version = useSession().data?.version ?? ''
  const update = useUpdate().data
  const check = useCheckForUpdate()
  const install = useInstallUpdate()
  const available = update?.available

  return (
    <PanelSection title={t('settings.about')} description={t('app.version', { version })}>
      <div className="flex max-w-xl flex-col items-start gap-5">
        {available ? (
          <section className="flex flex-col gap-2" aria-labelledby="update-title">
            <h3 id="update-title" className="font-medium">
              {t('update.available', { version: available.version })}
            </h3>
            {available.notes.length > 0 && (
              <ul className="list-disc space-y-1 pl-5">
                {available.notes.map((note) => (
                  <li key={note}>{note}</li>
                ))}
              </ul>
            )}
            <p className="text-muted-foreground">{t('update.safe')}</p>
          </section>
        ) : (
          update?.checkedAt && (
            <p>
              {t('update.latest')}{' '}
              <span className="text-muted-foreground">
                {t('update.checkedAt', { date: formatDateTime(update.checkedAt, i18n.language) })}
              </span>
            </p>
          )
        )}
        <FormError message={install.error?.message ?? check.error?.message} />
        <div className="flex flex-wrap gap-2 empty:hidden">
          {available && <Button onClick={() => install.mutate()}>{t('update.install')}</Button>}
          {update?.enabled && (
            <Button variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
              {check.isPending && <Spinner aria-hidden />}
              {t('update.check')}
            </Button>
          )}
          {onNews && (
            <Button variant="ghost" onClick={onNews}>
              <SparklesIcon aria-hidden />
              {t('news.open')}
            </Button>
          )}
        </div>
      </div>
      <UpdatingDialog open={install.isPending || install.isSuccess} started={install.isSuccess} from={version} />
    </PanelSection>
  )
}
