import { useId } from 'react'

import { Field, FieldContent, FieldDescription, FieldLabel } from '@/components/ui/field'
import { Switch } from '@/components/ui/switch'

type Props = {
  label: string
  hint?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
  disabled?: boolean
}

/** Something to turn on or off, with the switch at the end of the line. */
export function SwitchField({ label, hint, ...control }: Props) {
  const id = useId()
  return (
    <Field orientation="horizontal">
      <FieldContent>
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>}
      </FieldContent>
      <Switch id={id} aria-describedby={hint ? `${id}-hint` : undefined} {...control} />
    </Field>
  )
}
