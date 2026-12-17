import { useTranslation } from 'react-i18next'

import { AccountIcon } from '@/components/Mark'
import { SelectField } from '@/components/SelectField'
import { type Account, accountName, type Person } from '@/lib/accounts'

type Props = {
  /** See walletsOf. */
  wallets: Account[]
  people: Person[]
  value: number | undefined
  onValueChange: (wallet: number) => void
}

/** Whose cash it is. For families with more than one wallet. */
export function WalletField({ wallets, people, ...field }: Props) {
  const { t } = useTranslation()
  return (
    <SelectField
      label={t('cash.whose')}
      options={wallets.map((a) => ({ value: a.id, label: accountName(a, people, t), icon: <AccountIcon type="cash" /> }))}
      {...field}
    />
  )
}
