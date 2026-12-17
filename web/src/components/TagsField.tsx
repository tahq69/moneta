import { TagIcon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TagChip } from '@/components/TagChip'
import { TagPicker } from '@/components/TagPicker'
import { Button } from '@/components/ui/button'
import { Field, FieldDescription, FieldError } from '@/components/ui/field'
import { nextColor, type Tag, type TagFields } from '@/lib/tags'

type Props = {
  label: string
  hint?: string
  tags: Tag[]
  value: number[]
  onValueChange: (tags: number[]) => void
  /** Makes a tag at once: it is there also when the form is closed without saving. */
  onNew: (fields: TagFields) => Promise<Tag>
  /** What gets the tags. */
  about?: string
}

/** The tags of something in a form. */
export function TagsField({ label, hint, tags, value, onValueChange, onNew, about }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [error, setError] = useState<string>()
  const chosen = value.flatMap((one) => tags.find((tag) => tag.id === one) ?? [])

  async function create(name: string) {
    setError(undefined)
    try {
      const tag = await onNew({ name, color: nextColor(tags) })
      onValueChange([...value, tag.id])
    } catch (problem) {
      setError((problem as Error).message)
      setOpen(false)
    }
  }

  return (
    <Field role="group" aria-labelledby={`${id}-label`} aria-describedby={error || hint ? `${id}-hint` : undefined}>
      <p id={`${id}-label`} className="text-sm leading-snug font-medium">
        {label}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {chosen.map((tag) => (
          <TagChip key={tag.id} tag={tag} onRemove={() => onValueChange(value.filter((one) => one !== tag.id))} />
        ))}
        <Button
          ref={setButton}
          type="button"
          variant="secondary"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          <TagIcon aria-hidden />
          {t('tags.add')}
        </Button>
      </div>
      <TagPicker
        open={open}
        onClose={() => setOpen(false)}
        anchor={button}
        tags={tags}
        value={value}
        onToggle={(tag, on) => onValueChange(on ? [...value, tag] : value.filter((one) => one !== tag))}
        onCreate={(name) => void create(name)}
        about={about}
      />
      {error ? (
        <FieldError id={`${id}-hint`}>{error}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      )}
    </Field>
  )
}
