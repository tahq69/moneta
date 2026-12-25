import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TextField } from '@/components/TextField'
import { formatAmount, parseAmount } from '@/lib/format'

type Props = {
  label: string
  hint?: string
  /** The label is only for screen readers: where the place already says what it is. */
  compact?: boolean
  placeholder?: string
  /** What else is wrong with it: an amount that is needed, for example. */
  error?: string
  /** It is never below zero, so phones can show a keyboard with digits only. */
  digits?: boolean
  autoFocus?: boolean
  /** Cents. Undefined: the text is not an amount, and the field says so. An empty field is 0. */
  value: number | undefined
  onValueChange: (cents: number | undefined) => void
}

/** An amount in euros. People can type it any way they are used to; it is tidied when they leave the field. */
export function MoneyField({ label, hint, compact, placeholder, error, digits, autoFocus, value, onValueChange }: Props) {
  const { t, i18n } = useTranslation()
  const write = (cents: number) => formatAmount(cents, i18n.language)
  const [text, setText] = useState(value ? write(value) : '')

  return (
    <TextField
      label={label}
      hint={hint}
      compact={compact}
      placeholder={placeholder}
      error={value === undefined ? t('accounts.amountInvalid', { example: write(123456) }) : error}
      required={false}
      autoComplete="off"
      autoFocus={autoFocus}
      inputMode={digits ? 'decimal' : undefined}
      className="tabular-nums"
      value={text}
      onValueChange={(next) => {
        setText(next)
        onValueChange(next.trim() ? parseAmount(next) : 0)
      }}
      onBlur={() => {
        if (value !== undefined && text.trim()) setText(write(value))
      }}
    />
  )
}
