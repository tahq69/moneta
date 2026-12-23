import { useNavigate } from '@tanstack/react-router'
import { ArchiveIcon, CircleHelpIcon, ReceiptEuroIcon, TagIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { useTags } from '@/api/tags'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { Mark, TagMark } from '@/components/Mark'
import { Panel } from '@/components/Panel'
import { PanelSection } from '@/components/PanelSection'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { formatMoney, formatPeriod } from '@/lib/format'
import { type TagCost, tagColor } from '@/lib/tags'
import type { TaxYear } from '@/lib/tax'

type CostActions = {
  onOpenTag: (tag: TagCost) => void
  /** Where tags are made, renamed and deleted. */
  onOpenTags: () => void
  onOpenPayments: () => void
}
type Props = CostActions & {
  onOpenTax: (year: number) => void
  /** Undefined while they are being loaded. */
  tags?: TagCost[]
  /** The newest first. The running year is always there. */
  taxes?: TaxYear[]
  error?: string
  onRetry: () => void
}

export function ReportsRoute() {
  const navigate = useNavigate()
  const tags = useTags()
  return (
    <ReportsPage
      tags={tags.data}
      error={tags.error?.message}
      onRetry={() => void tags.refetch()}
      onOpenTag={({ id }) => void navigate({ to: '/reports/tags/$id', params: { id: String(id) } })}
      onOpenTags={() => void navigate({ to: '/settings/tags' })}
      onOpenPayments={() => void navigate({ to: '/transactions' })}
      onOpenTax={() => {}}
    />
  )
}

// Designed in Storybook (Pages/Reports); ReportsRoute connects it to the API. M12 brings the tax refund.
export function ReportsPage({ tags, taxes, error, onRetry, onOpenTax, ...actions }: Props) {
  const { t } = useTranslation()
  return (
    <Panel>
      <PanelSection title={t('reports.tags')} description={t('reports.tagsHint')}>
        {error ? (
          <LoadFailed message={error} onRetry={onRetry} />
        ) : tags ? (
          <Costs tags={tags} {...actions} />
        ) : (
          <div role="status" aria-label={t('app.loading')} className="flex max-w-3xl flex-col gap-6">
            {['w-40', 'w-24', 'w-32'].map((width) => (
              <div key={width} className="flex items-center gap-4">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className={`h-5 ${width}`} />
                <Skeleton className="ml-auto h-5 w-20" />
              </div>
            ))}
          </div>
        )}
      </PanelSection>
      {!error && taxes && (
        <PanelSection title={t('tax.title')} description={t('tax.text')}>
          <Taxes taxes={taxes} onOpen={onOpenTax} />
        </PanelSection>
      )}
    </Panel>
  )
}

function Taxes({ taxes, onOpen }: { taxes: TaxYear[]; onOpen: (year: number) => void }) {
  const { t, i18n } = useTranslation()
  const [newest] = taxes
  if (taxes.every(({ back, questions }) => !back && !questions)) {
    return (
      <Button variant="secondary" onClick={() => onOpen(newest.year)}>
        <CircleHelpIcon aria-hidden />
        {t('tax.howItWorks')}
      </Button>
    )
  }
  return (
    <ul className="max-w-3xl">
      {taxes.map(({ year, stage, back, questions }) => (
        <li key={year}>
          <ListRow
            faint={stage === 'late'}
            mark={
              <Mark>
                <ReceiptEuroIcon strokeWidth={1.5} />
              </Mark>
            }
            title={year}
            detail={[t(`tax.short.${stage}`), questions > 0 && t('tax.asks', { count: questions })].filter(Boolean).join(' · ')}
            end={t('tax.about', { amount: formatMoney(back, i18n.language) })}
            onClick={() => onOpen(year)}
          />
        </li>
      ))}
    </ul>
  )
}

function Costs({ tags, onOpenTag, onOpenTags, onOpenPayments }: CostActions & { tags: TagCost[] }) {
  const { t, i18n } = useTranslation()
  const [old, setOld] = useState(false)
  const used = tags
    .filter((tag) => tag.payments > 0)
    .toSorted((a, b) => b.cost - a.cost || a.name.localeCompare(b.name, i18n.language))
  const now = used.filter((tag) => !tag.archived)
  const archived = used.filter((tag) => tag.archived)
  const most = Math.max(1, ...used.map((tag) => tag.cost))
  const shown = old ? [...now, ...archived] : now

  if (used.length === 0) {
    return (
      <div className="max-w-2xl">
        <p className="text-lg">{t('reports.empty')}</p>
        <p className="mt-1 mb-6 text-pretty text-muted-foreground">{t('reports.emptyHint')}</p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={onOpenPayments}>{t('reports.openPayments')}</Button>
          <Button variant="secondary" onClick={onOpenTags}>
            <TagIcon aria-hidden />
            {t('reports.manage')}
          </Button>
        </div>
      </div>
    )
  }
  return (
    <div className="max-w-3xl">
      <ul className="flex flex-col gap-1">
        {shown.map((tag) => (
          <li key={tag.id}>
            <ListRow
              faint={tag.archived}
              mark={<TagMark tag={tag} />}
              title={tag.name}
              detail={
                <>
                  {[
                    tag.archived && t('tags.archived'),
                    tag.from && formatPeriod(tag.from, tag.to!, i18n.language),
                    t('categories.payments', { count: tag.payments }),
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  {/* How it compares with the others; the amount says it in numbers. */}
                  <span aria-hidden className="mt-2 block h-1.5 rounded-full bg-foreground/5">
                    <span
                      className="block h-full rounded-full"
                      style={{ width: `${Math.max(1, (tag.cost / most) * 100)}%`, background: tagColor(tag) }}
                    />
                  </span>
                </>
              }
              // As wide for every tag, so that the bars beside it can be compared.
              end={<span className="block min-w-24 text-right">{formatMoney(tag.cost, i18n.language)}</span>}
              onClick={() => onOpenTag(tag)}
            />
          </li>
        ))}
      </ul>
      <div className="mt-4 -ml-4 flex flex-wrap">
        {archived.length > 0 && (
          <Button variant="ghost" aria-expanded={old} onClick={() => setOld(!old)}>
            <ArchiveIcon aria-hidden />
            {old ? t('reports.hideArchived') : t('reports.showArchived', { count: archived.length })}
          </Button>
        )}
        <Button variant="ghost" onClick={onOpenTags}>
          <TagIcon aria-hidden />
          {t('reports.manage')}
        </Button>
      </div>
      <p className="mt-4 text-sm text-pretty text-muted-foreground">{t('reports.twice')}</p>
    </div>
  )
}
