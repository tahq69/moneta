import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { TagSheet } from '@/components/TagSheet'
import type { Done } from '@/lib/rules'
import type { Tag, TagFields } from '@/lib/tags'

/** What every page can do that shows tags. */
export type TagActions = {
  onSave: (fields: TagFields, tag?: Tag) => Promise<unknown>
  onArchive: (tag: Tag, archived: boolean) => Promise<unknown>
  /** Payments and rules lose it. */
  onDelete: (tag: Tag) => Promise<Pick<Done, 'undo'>>
  onMakeRule: (tag: Tag) => void
}
type Options = TagActions & {
  tags: Tag[]
  onOpenReport?: (tag: Tag) => void
  /** After the tag was deleted. */
  onGone?: () => void
}

/** The sheet of a tag, and what is said after it. `show()` without a tag makes a new one. */
export function useTagSheet({ tags, onSave, onArchive, onDelete, onGone, ...links }: Options) {
  const { t } = useTranslation()
  // The tag stays while the sheet slides out, and every opening starts afresh.
  const [state, setState] = useState<{ open: boolean; tag?: Tag; time: number }>({ open: false, time: 0 })
  const close = () => setState((s) => ({ ...s, open: false }))

  /** Does something, says so, and offers the way back. */
  async function change(act: () => Promise<() => Promise<unknown>>, text: string) {
    close()
    try {
      const undo = await act()
      const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
      toast.success(text, { id: 'tags', action: { label: t('common.undo'), onClick: back } })
      return true
    } catch (problem) {
      toast.error((problem as Error).message)
      return false
    }
  }

  return {
    show: (tag?: Tag) => setState((s) => ({ open: true, tag, time: s.time + 1 })),
    sheet: (
      <TagSheet
        key={state.time}
        open={state.open}
        onClose={close}
        tags={tags}
        tag={state.tag}
        onSave={async (fields) => {
          await onSave(fields, state.tag)
          close()
          toast.success(t('tags.saved', { name: fields.name }), { id: 'tags' })
        }}
        onArchive={(tag, archived) =>
          void change(
            async () => {
              await onArchive(tag, archived)
              return () => onArchive(tag, !archived)
            },
            t(archived ? 'tags.archivedNow' : 'tags.restored', { name: tag.name }),
          )
        }
        onDelete={async (tag) => {
          if (await change(async () => (await onDelete(tag)).undo, t('tags.deleted', { name: tag.name }))) onGone?.()
        }}
        {...links}
      />
    ),
  }
}
