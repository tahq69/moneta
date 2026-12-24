import { ExternalLinkIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { PanelSection } from '@/components/PanelSection'
import { Button } from '@/components/ui/button'

const ISSUES = 'https://github.com/tahq69/moneta/issues'

/** How to tell the developer that something is wrong: where to write, and where the logs are. */
export function ReportProblem({ here }: { here: boolean }) {
  const { t } = useTranslation()
  return (
    <PanelSection title={t('report.title')} description={t('report.description')}>
      <div className="flex max-w-xl flex-col items-start gap-3">
        <p className="text-pretty">{t(here ? 'report.log' : 'report.logOnPc')}</p>
        <p className="text-sm text-pretty text-muted-foreground">{t('report.public')}</p>
        <Button asChild variant="secondary">
          <a href={ISSUES} target="_blank" rel="noreferrer">
            <ExternalLinkIcon aria-hidden />
            {t('report.open')}
          </a>
        </Button>
      </div>
    </PanelSection>
  )
}
