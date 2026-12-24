import { useRouter } from '@tanstack/react-router'
import { FolderOpenIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { useComputer, useComputerActions } from '@/api/computer'
import { AboutMoneta } from '@/components/AboutMoneta'
import { LoadFailed } from '@/components/LoadFailed'
import { PanelSection } from '@/components/PanelSection'
import { PhoneAccess } from '@/components/PhoneAccess'
import { ReportProblem } from '@/components/ReportProblem'
import { SelectField } from '@/components/SelectField'
import { SwitchField } from '@/components/SwitchField'
import { WhatsNewSheet } from '@/components/WhatsNewSheet'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import type { Computer, Release } from '@/lib/computer'
import { onThisPc } from '@/lib/device'
import { LANGUAGE_NAMES, LANGUAGES } from '@/lib/i18n'

type Props = {
  /** Undefined while it is being loaded. */
  data?: { computer: Computer; releases: Release[] }
  error?: string
  onRetry: () => void
  onSave: (change: Partial<Pick<Computer, 'language' | 'startWithWindows'>>) => Promise<unknown>
  onPhone: (on: boolean) => Promise<unknown>
  /** Opens the folder in Windows. */
  onOpenFolder: () => void
  onOpen: (page: string) => void
  /** False on a phone: what belongs to the computer is left out. */
  here?: boolean
}

/** Settings → General on the server. */
export function GeneralRoute() {
  const router = useRouter()
  const computer = useComputer()
  const actions = useComputerActions()
  return (
    <GeneralPage
      data={computer.data}
      error={computer.error?.message}
      onRetry={() => void computer.refetch()}
      onOpen={(page) => router.history.push(page)}
      {...actions}
    />
  )
}

// Designed in Storybook (Pages/General); GeneralRoute connects it to the API.
export function GeneralPage({ data, error, onRetry, onSave, onPhone, onOpenFolder, onOpen, here = onThisPc() }: Props) {
  const { t } = useTranslation()
  const [news, setNews] = useState(false)
  const computer = data?.computer

  // It moves at once; when it was not saved, it goes back and says why.
  const [changing, setChanging] = useState<Partial<Computer>>()
  async function save(change: Partial<Pick<Computer, 'language' | 'startWithWindows'>>) {
    setChanging(change)
    await onSave(change).catch((problem: Error) => toast.error(problem.message))
    setChanging(undefined)
  }
  const shown = computer && { ...computer, ...changing }

  return (
    <>
      {/* First, because the note about a new version leads here. */}
      <AboutMoneta onNews={data && (() => setNews(true))} />
      <PanelSection title={t('phone.title')} description={t('phone.description')}>
        {error ? (
          <LoadFailed message={error} onRetry={onRetry} />
        ) : shown ? (
          <PhoneAccess access={shown.phone} onChange={onPhone} here={here} />
        ) : (
          <Loading />
        )}
      </PanelSection>
      {shown && here && (
        <PanelSection title={t('computer.title')}>
          <div className="flex max-w-xl flex-col gap-8">
            <SwitchField
              label={t('computer.start')}
              hint={t('computer.startHint')}
              checked={shown.startWithWindows}
              disabled={!!changing}
              onCheckedChange={(startWithWindows) => void save({ startWithWindows })}
            />
            <SelectField
              label={t('computer.language')}
              hint={t('computer.languageHint')}
              options={LANGUAGES.map((value) => ({ value, label: LANGUAGE_NAMES[value] }))}
              value={shown.language}
              onValueChange={(language) => void save({ language })}
            />
            <div className="flex flex-col items-start gap-3">
              <div>
                <p className="font-medium">{t('computer.data')}</p>
                <p className="text-sm wrap-anywhere text-muted-foreground">{shown.dataFolder}</p>
              </div>
              <Button type="button" variant="secondary" onClick={onOpenFolder}>
                <FolderOpenIcon aria-hidden />
                {t('computer.openFolder')}
              </Button>
            </div>
          </div>
        </PanelSection>
      )}
      <ReportProblem here={here} />
      <PanelSection title={t('licenses.title')} description={t('licenses.description')}>
        <Button asChild variant="link" className="self-start px-0">
          <a href="/licenses.txt" target="_blank" rel="noreferrer">
            {t('licenses.open')}
          </a>
        </Button>
      </PanelSection>
      <WhatsNewSheet open={news} onClose={() => setNews(false)} releases={data?.releases ?? []} onOpen={onOpen} />
    </>
  )
}

function Loading() {
  const { t } = useTranslation()
  return (
    <div role="status" aria-label={t('app.loading')} className="flex max-w-xl items-center justify-between gap-4">
      <Skeleton className="h-5 w-64" />
      <Skeleton className="h-6 w-10 rounded-full" />
    </div>
  )
}
