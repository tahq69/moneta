import { type ComponentProps, useId } from 'react'

import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'

type Props = Omit<ComponentProps<typeof Input>, 'id' | 'onChange' | 'value'> & {
  label: string
  hint?: string
  /** What is wrong with the value; it takes the place of the hint. */
  error?: string
  value: string
  onValueChange: (value: string) => void
}

/** A labelled text input with an optional hint or problem under it. */
export function TextField({ label, hint, error, onValueChange, ...input }: Props) {
  const id = useId()
  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        required
        maxLength={100}
        aria-invalid={error ? true : undefined}
        aria-describedby={error || hint ? `${id}-hint` : undefined}
        onChange={(e) => onValueChange(e.target.value)}
        {...input}
      />
      {error ? (
        <FieldError id={`${id}-hint`}>{error}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      )}
    </Field>
  )
}
