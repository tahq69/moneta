import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { FormSheet } from '@/components/FormSheet'
import { SwitchField } from '@/components/SwitchField'
import type { ForecastAccount } from '@/lib/forecast'
import { formatMoney } from '@/lib/format'

type Props = {
  open: boolean
  onClose: () => void
  accounts: ForecastAccount[]
  accountOf: (id: number) => string
  /** Saves at once. */
  onCount: (account: number, counted: boolean) => Promise<unknown>
}

/** Which accounts have money to spend: a card for one purpose, or an old one, can stay out of all sums ahead. */
export function ForecastAccountsSheet({ open, onClose, accounts, accountOf, onCount }: Props) {
  const { t, i18n } = useTranslation()
  // A switch moves at once, while it is still being saved.
  const [changing, setChanging] = useState<{ id: number; counted: boolean }>()
  const [problem, setProblem] = useState<string>()

  async function change(id: number, counted: boolean) {
    setChanging({ id, counted })
    setProblem(undefined)
    try {
      await onCount(id, counted)
    } catch (error) {
      setProblem((error as Error).message)
    } finally {
      setChanging(undefined)
    }
  }

  return (
    <FormSheet open={open} onClose={onClose} title={t('forecast.choose')}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        <p className="text-pretty text-muted-foreground">{t('forecast.chooseHint')}</p>
        {accounts.map(({ id, balance, counted }) => (
          <SwitchField
            key={id}
            label={accountOf(id)}
            hint={formatMoney(balance, i18n.language)}
            checked={changing?.id === id ? changing.counted : counted}
            disabled={!!changing}
            onCheckedChange={(next) => void change(id, next)}
          />
        ))}
        <FormError message={problem} />
      </div>
    </FormSheet>
  )
}
