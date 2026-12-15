import { cn } from 'cn'
import { ChevronDownIcon } from 'lucide-react'
import { type ComponentProps, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { type CategoryChoice, CategoryPicker } from '@/components/CategoryPicker'
import { CategoryIcon } from '@/components/Mark'
import { Field, FieldDescription, FieldError, FieldLabel } from '@/components/ui/field'
import { useCategories } from '@/lib/categories'

type Props = Omit<ComponentProps<typeof CategoryPicker>, 'open' | 'onClose' | 'anchor' | 'onChoose'> & {
  label: string
  hint?: string
  error?: string
  /** Smaller, and the label is only for screen readers: where the place already says what it is. */
  compact?: boolean
  /** Shown while nothing is chosen. */
  placeholder: string
  onValueChange: (value: CategoryChoice) => void
}

/** A category in a form. */
export function CategoryField({ label, hint, error, compact, placeholder, onValueChange, ...picker }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const views = useCategories(picker.categories)
  const { value } = picker
  const chosen = typeof value === 'number' ? views.get(value) : undefined
  const name = value === 'none' ? t('transactions.noCategory') : chosen?.path

  return (
    <Field data-invalid={error ? true : undefined}>
      <FieldLabel id={`${id}-label`} htmlFor={id} className={compact ? 'sr-only' : undefined}>
        {label}
      </FieldLabel>
      <button
        ref={setButton}
        id={id}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error || hint ? `${id}-hint` : undefined}
        onClick={() => setOpen(!open)}
        className={cn(
          'flex items-center gap-3 rounded-lg border border-input text-left text-base transition-colors outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 md:text-sm dark:bg-input/30 [&_svg]:size-4 [&_svg]:shrink-0',
          error && 'border-destructive',
          compact ? 'h-9 px-3' : 'min-h-11 px-4 py-2',
        )}
      >
        {chosen && <CategoryIcon icon={chosen.icon} />}
        <span
          id={`${id}-value`}
          title={compact ? name : undefined}
          className={cn('min-w-0 flex-1', compact ? 'truncate' : 'wrap-break-word', !name && 'text-muted-foreground')}
        >
          {(compact ? chosen?.name : undefined) ?? name ?? placeholder}
        </span>
        <ChevronDownIcon aria-hidden className="text-muted-foreground" />
      </button>
      <CategoryPicker
        {...picker}
        open={open}
        onClose={() => setOpen(false)}
        anchor={button}
        onChoose={onValueChange}
      />
      {error ? (
        <FieldError id={`${id}-hint`}>{error}</FieldError>
      ) : (
        hint && <FieldDescription id={`${id}-hint`}>{hint}</FieldDescription>
      )}
    </Field>
  )
}
