import { ArchiveIcon, ArchiveRestoreIcon, ChartPieIcon, SparklesIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { TagMark } from '@/components/Mark'
import { RadioGrid } from '@/components/RadioGrid'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import { findTag, nextColor, type Tag, TAG_COLORS, tagColor, type TagFields } from '@/lib/tags'

type Props = {
  tags: Tag[]
  /** The tag to change. Without it the sheet makes a new one. */
  tag?: Tag
  onSave: (fields: TagFields) => Promise<unknown>
  onArchive: (tag: Tag, archived: boolean) => void
  onDelete: (tag: Tag) => void
  /** Opens the page that makes a rule which adds it. */
  onMakeRule: (tag: Tag) => void
  /** Missing: people are on that page already. */
  onOpenReport?: (tag: Tag) => void
}

/** Makes, changes, archives or deletes a tag. */
export function TagSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.tag ? 'tags.one' : 'tags.new')}>
      <TagForm {...form} />
    </FormSheet>
  )
}

function TagForm({ tags, tag, onSave, ...actions }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(tag?.name ?? '')
  const [color, setColor] = useState(tag?.color ?? nextColor(tags))
  const others = tags.filter((one) => one.id !== tag?.id)
  const taken = name.trim() ? findTag(others, name) : undefined

  return (
    <SheetForm
      submit={t('common.save')}
      onSubmit={async () => {
        if (!taken && name.trim()) await onSave({ name: name.trim(), color })
      }}
      more={tag && <More tag={tag} {...actions} />}
    >
      <p aria-live="polite" className="flex min-h-14 items-center gap-4 text-lg font-medium">
        <TagMark tag={{ color }} />
        <span className="min-w-0 wrap-anywhere">{name.trim() || t('tags.new')}</span>
      </p>
      <TextField
        label={t('tags.name')}
        hint={t('tags.nameHint')}
        error={taken && t(taken.archived ? 'tags.takenArchived' : 'tags.taken', { name: taken.name })}
        maxLength={40}
        autoFocus={!tag}
        autoComplete="off"
        value={name}
        onValueChange={setName}
      />
      <RadioGrid
        label={t('categories.color')}
        options={TAG_COLORS.map((value) => ({
          value,
          name: t(`categories.colors.${value}`),
          picture: <span aria-hidden className="size-7 rounded-full" style={{ background: tagColor({ color: value }) }} />,
        }))}
        value={color}
        onValueChange={setColor}
      />
    </SheetForm>
  )
}

type MoreProps = Pick<Props, 'onArchive' | 'onDelete' | 'onMakeRule' | 'onOpenReport'> & { tag: Tag }

function More({ tag, onArchive, onDelete, onMakeRule, onOpenReport }: MoreProps) {
  const { t } = useTranslation()
  const lost = [
    tag.payments ? t('tags.deleteText', { count: tag.payments }) : t('tags.deleteUnused'),
    tag.rules > 0 && t('tags.deleteRules', { count: tag.rules }),
  ]
  return (
    <div className="mt-8 flex flex-col items-start gap-6">
      <div className="-ml-4 flex flex-col items-start">
        {onOpenReport && tag.payments > 0 && (
          <Button type="button" variant="ghost" onClick={() => onOpenReport(tag)}>
            <ChartPieIcon aria-hidden />
            {t('tags.openReport')}
          </Button>
        )}
        {!tag.archived && (
          <Button type="button" variant="ghost" onClick={() => onMakeRule(tag)}>
            <SparklesIcon aria-hidden />
            {t('tags.makeRule')}
          </Button>
        )}
        <Button type="button" variant="ghost" onClick={() => onArchive(tag, !tag.archived)}>
          {tag.archived ? <ArchiveRestoreIcon aria-hidden /> : <ArchiveIcon aria-hidden />}
          {t(tag.archived ? 'tags.restore' : 'tags.archive')}
        </Button>
        {!tag.archived && <p className="pl-4 text-sm text-pretty text-muted-foreground">{t('tags.archiveHint')}</p>}
      </div>
      <ConfirmDialog
        title={t('tags.deleteTitle', { name: tag.name })}
        text={lost.filter(Boolean).join(' ')}
        action={t('tags.delete')}
        onConfirm={() => onDelete(tag)}
      >
        <Button type="button" variant="destructive">
          {t('tags.delete')}
        </Button>
      </ConfirmDialog>
    </div>
  )
}
