import { useTranslation } from 'react-i18next'

import { useSession } from '@/api/session'
import { useCheckForUpdate, useInstallUpdate, useUpdate } from '@/api/update'
import { FormError } from '@/components/FormError'
import { UpdatingDialog } from '@/components/UpdatingDialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Spinner } from '@/components/ui/spinner'
import { formatDateTime } from '@/lib/format'

export function GeneralPage() {
  return (
    <div className="flex max-w-xl flex-col gap-6">
      <AboutCard />
    </div>
  )
}

function AboutCard() {
  const { t, i18n } = useTranslation()
  const version = useSession().data?.version ?? ''
  const update = useUpdate().data
  const check = useCheckForUpdate()
  const install = useInstallUpdate()
  const available = update?.available

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('settings.about')}</CardTitle>
        <CardDescription>{t('app.version', { version })}</CardDescription>
      </CardHeader>
      {update?.enabled && (
        <CardContent className="flex flex-col items-start gap-4">
          {available ? (
            <section className="flex flex-col gap-2" aria-labelledby="update-title">
              <h2 id="update-title" className="font-medium">
                {t('update.available', { version: available.version })}
              </h2>
              {available.notes.length > 0 && (
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  {available.notes.map((note) => (
                    <li key={note}>{note}</li>
                  ))}
                </ul>
              )}
              <p className="text-sm text-muted-foreground">{t('update.safe')}</p>
            </section>
          ) : (
            update.checkedAt && (
              <p className="text-sm">
                {t('update.latest')}{' '}
                <span className="text-muted-foreground">
                  {t('update.checkedAt', { date: formatDateTime(update.checkedAt, i18n.language) })}
                </span>
              </p>
            )
          )}
          <FormError message={install.error?.message ?? check.error?.message} />
          <div className="flex flex-wrap gap-2">
            {available && <Button onClick={() => install.mutate()}>{t('update.install')}</Button>}
            <Button variant="outline" disabled={check.isPending} onClick={() => check.mutate()}>
              {check.isPending && <Spinner aria-hidden />}
              {t('update.check')}
            </Button>
          </div>
        </CardContent>
      )}
      <UpdatingDialog open={install.isPending || install.isSuccess} started={install.isSuccess} from={version} />
    </Card>
  )
}
