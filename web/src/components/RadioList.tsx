import { type ReactNode, useId } from 'react'

import { FieldDescription, FieldError, FieldLegend, FieldSet } from '@/components/ui/field'

type Props<Value> = {
  label: string
  /** When the page says it already; screen readers still hear it. */
  hideLabel?: boolean
  hint?: string
  error?: string
  options: { value: Value; title: ReactNode; detail?: ReactNode; end?: ReactNode }[]
  value: Value | undefined
  onValueChange: (value: Value) => void
}

/**
 * One choice out of a few, as a list: a choice must not look like a button. One stop for the tab key; the arrows
 * move inside. The dot fills and empties with a little bounce.
 */
export function RadioList<Value extends string | number>({ label, hideLabel, hint, error, options, value, onValueChange }: Props<Value>) {
  const id = useId()
  return (
    <FieldSet className="gap-0" aria-describedby={error || hint ? `${id}-hint` : undefined}>
      <FieldLegend variant="label" className={hideLabel ? 'sr-only' : 'mb-2'}>
        {label}
      </FieldLegend>
      {options.map((option) => (
        <label
          key={option.value}
          className={`-mx-3 flex cursor-pointer items-center rounded-2xl px-3 py-2 hover:bg-accent has-focus-visible:ring-3 has-focus-visible:ring-ring ${option.detail || option.end ? 'min-h-14 gap-4' : 'min-h-12 gap-3'}`}
        >
          <input
            type="radio"
            name={id}
            checked={option.value === value}
            onChange={() => onValueChange(option.value)}
            className="size-5 shrink-0 cursor-pointer appearance-none rounded-full border border-input bg-background outline-none checked:border-6 checked:border-primary motion-safe:transition-[border-width,border-color] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.3,1.9,0.5,1)] motion-safe:checked:animate-[radio-pop_420ms_ease-out] dark:border-foreground/40 dark:checked:border-primary"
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
