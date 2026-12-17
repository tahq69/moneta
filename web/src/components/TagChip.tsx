import { cn } from 'cn'
import { XIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { type Tag, tagColor } from '@/lib/tags'

type Look = Pick<Tag, 'name' | 'color'>

type Props = {
  tag: Look
  /** Makes it as large as a thumb needs, with a cross. */
  onRemove?: () => void
}

/** A tag, by its name in its colour. */
export function TagChip({ tag, onRemove }: Props) {
  const { t } = useTranslation()
  return (
    <span
      style={{ background: `color-mix(in srgb, ${tagColor(tag)} 22%, transparent)` }}
      className={cn(
        'inline-flex max-w-full items-center rounded-full',
        onRemove ? 'pl-3.5 text-base md:text-sm' : 'px-2.5 py-0.5 text-xs leading-4',
      )}
    >
      <span className={cn('min-w-0', onRemove ? 'wrap-anywhere' : 'truncate')}>{tag.name}</span>
      {onRemove && (
        <button
          type="button"
          aria-label={t('tags.remove', { name: tag.name })}
          onClick={onRemove}
          className="relative grid size-9 shrink-0 place-items-center rounded-full outline-none after:absolute after:-inset-y-1 after:inset-x-0 hover:bg-foreground/10 focus-visible:ring-3 focus-visible:ring-ring"
        >
          <XIcon aria-hidden className="size-3.5" />
        </button>
      )}
    </span>
  )
}

const ROOM = 3 // on a line of a list

type ChipsProps = {
  tags: Look[]
  /** Shows every one. */
  all?: boolean
}

/** The tags of a line, as many as it has room for. */
export function TagChips({ tags, all }: ChipsProps) {
  const { t } = useTranslation()
  if (tags.length === 0) return null
  // One alone needs no "+1".
  const shown = all || tags.length <= ROOM + 1 ? tags : tags.slice(0, ROOM)
  const rest = tags.slice(shown.length)
  return (
    <span className="flex flex-wrap items-center gap-1">
      <span className="sr-only">{t('settings.tags')}: </span>
      {shown.map((tag) => (
        <TagChip key={tag.name} tag={tag} />
      ))}
      {rest.length > 0 && (
        <span className="px-1 text-xs">
          +{rest.length}
          <span className="sr-only">: {rest.map((tag) => tag.name).join(', ')}</span>
        </span>
      )}
    </span>
  )
}
