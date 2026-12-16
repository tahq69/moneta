import { type ReactNode, useId } from 'react'

import { FieldDescription, FieldError, FieldLegend, FieldSet } from '@/components/ui/field'

type Props<Value> = {
  label: string
  hint?: string
  error?: string
  options: { value: Value; title: ReactNode; detail?: ReactNode; end?: ReactNode }[]
  value: Value | undefined
  onValueChange: (value: Value) => void
}

/** One choice that needs more than a name to decide. One stop for the tab key; the arrows move inside. */
export function RadioList<Value extends string | number>({ label, hint, error, options, value, onValueChange }: Props<Value>) {
  const id = useId()
  return (
    <FieldSet className="gap-0" aria-describedby={error || hint ? `${id}-hint` : undefined}>
      <FieldLegend variant="label" className="mb-2">
        {label}
      </FieldLegend>
      {options.map((option) => (
        <label
          key={option.value}
          className="-mx-3 flex min-h-14 cursor-pointer items-center gap-4 rounded-2xl px-3 py-2 transition-colors hover:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring"
        >
          <input
            type="radio"
            name={id}
            checked={option.value === value}
            onChange={() => onValueChange(option.value)}
            className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-background outline-none checked:border-6 checked:border-primary dark:border-foreground/40"
          />
          <span className="min-w-0 flex-1 wrap-anywhere">
            <span className="block">{option.title}</span>
            {option.detail && <span className="block text-sm text-muted-foreground">{option.detail}</span>}
          </span>
          {option.end && <span className="shrink-0 tabular-nums">{option.end}</span>}
        </label>
      ))}
      {error ? (
        <FieldError id={`${id}-hint`} className="mt-2">
          {error}
        </FieldError>
      ) : (
        hint && (
          <FieldDescription id={`${id}-hint`} className="mt-2">
            {hint}
          </FieldDescription>
        )
      )}
    </FieldSet>
  )
}
