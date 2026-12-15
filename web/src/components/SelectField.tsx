import { Combobox as ComboboxPrimitive } from '@base-ui/react'
import { cn } from 'cn'
import { type ReactNode, useId } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@/components/ui/combobox'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { useSheetElement } from '@/lib/sheet'

export type Option<Value> = { value: Value; label: string; icon?: ReactNode }

type Props<Value> = {
  label: string
  hint?: string
  error?: string
  /** Smaller, and the label is only for screen readers: where the place already says what it is. */
  compact?: boolean
  placeholder?: string
  options: Option<Value>[]
  value: Value | undefined
  onValueChange: (value: Value) => void
}

/** One choice from a short list. It opens from a button, so the keyboard of a phone stays closed. */
export function SelectField<Value extends string | number>(props: Props<Value>) {
  const { label, hint, error, compact, placeholder, options, value, onValueChange } = props
  const { t } = useTranslation()
  const id = useId()
  const sheet = useSheetElement()
  const chosen = options.find((o) => o.value === value) ?? null

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel id={`${id}-label`} htmlFor={id} className={compact ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <Combobox
        items={options}
        value={chosen}
        onValueChange={(option: Option<Value> | null) => option && onValueChange(option.value)}
        isItemEqualToValue={(a, b) => a?.value === b?.value}
      >
        <ComboboxTrigger
          id={id}
          aria-labelledby={`${id}-label ${id}-value`}
          aria-describedby={error || hint ? `${id}-hint` : undefined}
          aria-invalid={error ? true : undefined}
          className={cn(
            'flex items-center gap-3 rounded-lg border border-input text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-sm dark:bg-input/30',
            compact ? 'h-9 px-3' : 'h-11 px-4',
          )}
        >
          {chosen?.icon}
          <span id={`${id}-value`} className={`min-w-0 flex-1 truncate ${chosen ? '' : 'text-muted-foreground'}`}>
            {chosen?.label ?? placeholder}
          </span>
        </ComboboxTrigger>
        {/* In a sheet the list must be a part of it: outside, it cannot be pressed. */}
        <ComboboxPrimitive.Portal container={sheet}>
          <ComboboxContent aria-label={label} className="min-w-(--anchor-width) dark:ring-foreground/25">
            {/* Takes the keys: arrows, and letters to jump to a choice. */}
            <div className="sr-only">
              <ComboboxInput aria-label={label} inputMode="none" showTrigger={false} />
            </div>
            <ComboboxEmpty>{t('common.nothingFound')}</ComboboxEmpty>
            <ComboboxList aria-label={label}>
              {(option: Option<Value>) => (
                <ComboboxItem key={option.value} value={option}>
                  {option.icon}
                  {option.label}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </ComboboxPrimitive.Portal>
      </Combobox>
      {error ? (
        <FieldError id={`${id}-hint`}>{error}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      )}
    </Field>
  )
}
