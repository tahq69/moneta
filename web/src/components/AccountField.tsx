import { BuildingIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { AccountIcon } from '@/components/Mark'
import { SelectField } from '@/components/SelectField'
import { type Account, accountName, type Person } from '@/lib/accounts'
import type { TransferTarget } from '@/lib/transactions'

type Props = {
  label: string
  hint?: string
  error?: string
  accounts: Account[]
  people: Person[]
  /** Offers an own account that Moneta does not follow too. */
  outside?: boolean
  value: TransferTarget | undefined
  onValueChange: (account: TransferTarget) => void
}

/** The own account on the other side of a transfer. Loans are left out: paying them back is a payment of a debt. */
export function AccountField({ accounts, people, outside, value, ...field }: Props) {
  const { t } = useTranslation()
  const shown = accounts
    .filter((a) => a.type !== 'loan')
    .toSorted((a, b) => Number(a.archived) - Number(b.archived))
  return (
    <SelectField<TransferTarget>
      {...field}
      placeholder={t('transfers.choose')}
      options={[
        ...shown.map((a) => ({ value: a.id, label: accountName(a, people, t), icon: <AccountIcon type={a.type} /> })),
        ...(outside
          ? [{ value: 'outside' as const, label: t('transfers.outside'), icon: <BuildingIcon aria-hidden strokeWidth={1.5} /> }]
          : []),
      ]}
      value={value}
    />
  )
}
