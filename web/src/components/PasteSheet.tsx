import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet, SheetForm } from '@/components/FormSheet'
import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'

type Props = {
  open: boolean
  onClose: () => void
  label: string
  hint: string
  onPaste: (text: string) => Promise<unknown>
}

/** For banks without a file to download: a table copied from the screen. */
export function PasteSheet({ open, onClose, ...form }: Props) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('imports.paste')}>
      <PasteForm {...form} />
    </FormSheet>
  )
}

function PasteForm({ label, hint, onPaste }: Pick<Props, 'label' | 'hint' | 'onPaste'>) {
  const { t } = useTranslation()
  const id = useId()
  const [text, setText] = useState('')
  return (
    <SheetForm onSubmit={() => onPaste(text)} submit={t('common.continue')}>
      <Field>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        <Textarea
          id={id}
          required
          autoFocus
          wrap="off"
          rows={10}
          aria-describedby={`${id}-hint`}
          className="field-sizing-fixed resize-none px-4 py-3 whitespace-pre"
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      </Field>
    </SheetForm>
  )
}
