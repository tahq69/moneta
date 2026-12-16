import { FileSearchIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { DebtIcon } from '@/components/Mark'
import { SelectField } from '@/components/SelectField'
import type { Debt, DebtTarget } from '@/lib/debts'

type Props = {
  label: string
  hint?: string
  error?: string
  debts: Debt[]
  /** Offers the debt whose contract number stands in the payment: one rule for all loans of a bank. */
  reference?: boolean
  value: DebtTarget | undefined
  onValueChange: (debt: DebtTarget) => void
}

/** One of the debts. Those that are paid off come last: an old payment can still belong to them. */
export function DebtField({ debts, reference, value, ...field }: Props) {
  const { t } = useTranslation()
  return (
    <SelectField<DebtTarget>
      {...field}
      placeholder={t('debts.choose')}
      options={[
        ...debts
          .toSorted((a, b) => Number(!!a.closed) - Number(!!b.closed))
          .map((debt) => ({ value: debt.id, label: debt.name, icon: <DebtIcon kind={debt.kind} /> })),
        ...(reference
          ? [{ value: 'reference' as const, label: t('debts.byReference'), icon: <FileSearchIcon aria-hidden strokeWidth={1.5} /> }]
          : []),
      ]}
      value={value}
    />
  )
}
