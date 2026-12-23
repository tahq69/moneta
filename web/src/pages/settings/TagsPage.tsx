import { useNavigate } from '@tanstack/react-router'
import { PlusIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useTagActions, useTags } from '@/api/tags'
import { ListRow } from '@/components/ListRow'
import { LoadFailed } from '@/components/LoadFailed'
import { TagMark } from '@/components/Mark'
import { PanelSection } from '@/components/PanelSection'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { type TagActions, useTagSheet } from '@/components/useTagSheet'
import type { Tag } from '@/lib/tags'

type Actions = TagActions & { onOpenReport: (tag: Tag) => void }
type Props = Actions & {
  /** Undefined while they are being loaded. */
  tags?: Tag[]
  error?: string
  onRetry: () => void
}

export function TagsRoute() {
  const navigate = useNavigate()
  const tags = useTags()
  const actions = useTagActions()
  return (
    <TagsPage
      tags={tags.data}
      error={tags.error?.message}
      onRetry={() => void tags.refetch()}
      onSave={actions.save}
      onArchive={actions.archive}
      onDelete={actions.remove}
      onMakeRule={({ id }) => void navigate({ to: '/rules/new', search: { tag: id } as never })}
      onOpenReport={({ id }) => void navigate({ to: '/reports/tags/$id', params: { id: String(id) } })}
    />
  )
}

// Designed in Storybook (Pages/Tags); TagsRoute connects it to the API.
export function TagsPage({ tags, error, onRetry, ...actions }: Props) {
  const { t } = useTranslation()
  return (
    <PanelSection title={t('settings.tags')} description={t('tags.description')}>
      {error ? (
        <LoadFailed message={error} onRetry={onRetry} />
      ) : tags ? (
        <Tags tags={tags} {...actions} />
      ) : (
        <div role="status" aria-label={t('app.loading')} className="flex max-w-xl flex-col gap-4">
          {['w-40', 'w-24', 'w-32'].map((width) => (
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

function Tags({ tags, ...actions }: Actions & { tags: Tag[] }) {
  const { t, i18n } = useTranslation()
  const { sheet, show } = useTagSheet({ tags, ...actions })
  const sorted = tags.toSorted((a, b) => a.name.localeCompare(b.name, i18n.language))
  const archived = sorted.filter((tag) => tag.archived)
  const uses = ({ payments, rules }: Tag) =>
    [payments > 0 && t('categories.payments', { count: payments }), rules > 0 && t('categories.rules', { count: rules })]
      .filter(Boolean)
      .join(' · ')
  const line = (tag: Tag) => (
    <li key={tag.id}>
      <ListRow
        faint={tag.archived}
        mark={<TagMark tag={tag} />}
        title={tag.name}
        detail={uses(tag) || t('categories.unused')}
        onClick={() => show(tag)}
      />
    </li>
  )

  return (
    <div className="max-w-xl">
      {tags.length === 0 && (
        <div className="mb-6">
          <p className="text-lg">{t('tags.empty')}</p>
          <p className="mt-1 text-pretty text-muted-foreground">{t('tags.emptyHint')}</p>
        </div>
      )}
      <Button className="mb-4" onClick={() => show()}>
        <PlusIcon aria-hidden />
        {t('tags.new')}
      </Button>
      <ul>{sorted.filter((tag) => !tag.archived).map(line)}</ul>
      {archived.length > 0 && (
        <section aria-labelledby="archived-tags" className="mt-8">
          <h3 id="archived-tags" className="mb-2 font-medium">
            {t('tags.archiveTitle')}
          </h3>
          <ul>{archived.map(line)}</ul>
        </section>
      )}
      {sheet}
    </div>
  )
}
