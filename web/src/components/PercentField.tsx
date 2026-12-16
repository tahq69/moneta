import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { TextField } from '@/components/TextField'
import { formatAmount, formatRate, parseAmount } from '@/lib/format'

type Props = {
  label: string
  hint?: string
  /** Hundredths of a percent: 12.9% is 1290. Undefined: the text is not a rate. An empty field is 0. */
  value: number | undefined
  onValueChange: (rate: number | undefined) => void
}

const MOST = 1000_00 // nobody asks for more than 1000% a year

/** A yearly rate. It is typed as a number, with or without the sign. */
export function PercentField({ label, hint, value, onValueChange }: Props) {
  const { t, i18n } = useTranslation()
  const write = (rate: number) => formatAmount(rate, i18n.language).replace(/([.,]\d)0$|[.,]00$/, '$1')
  const [text, setText] = useState(value ? write(value) : '')
  return (
    <TextField
      label={label}
      hint={hint}
      error={value === undefined ? t('debts.rateInvalid', { example: formatRate(1290, i18n.language) }) : undefined}
      required={false}
      inputMode="decimal"
      autoComplete="off"
      placeholder="0"
      className="tabular-nums"
      value={text}
      onValueChange={(next) => {
        setText(next)
        const rate = next.trim() ? parseAmount(next.replace('%', '')) : 0
        onValueChange(rate !== undefined && rate >= 0 && rate <= MOST ? rate : undefined)
      }}
      onBlur={() => {
        if (value !== undefined && text.trim()) setText(write(value))
      }}
    />
  )
}
