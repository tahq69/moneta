import { type ComponentProps, useId } from 'react'

import { Field, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

type Props = Omit<ComponentProps<typeof Input>, 'id' | 'onChange' | 'value'> & {
  label: string
  hint?: string
  value: string
  onValueChange: (value: string) => void
}

/** A labelled text input with an optional hint under it. */
export function TextField({ label, hint, onValueChange, ...input }: Props) {
  const id = useId()
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        required
        maxLength={100}
        aria-describedby={hint ? `${id}-hint` : undefined}
        onChange={(e) => onValueChange(e.target.value)}
        {...input}
      />
      {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
    </Field>
  )
}
