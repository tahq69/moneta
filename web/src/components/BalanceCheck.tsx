import { useTranslation } from 'react-i18next'

import { Message } from '@/components/Message'
import { formatMoney } from '@/lib/format'

/** Does Moneta have the same balance as the bank? If not, how much is missing and what to do. */
export function BalanceCheck({ statement, moneta }: { statement: number; moneta: number }) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  if (statement === moneta) {
    return (
      <Message tone="positive" title={t('imports.balanceSame')}>
        {t('imports.balanceSameText', { amount: money(statement) })}
      </Message>
    )
  }
  return (
    <Message tone="warning" title={t('imports.balanceDiffers', { amount: money(Math.abs(statement - moneta)) })}>
      <p>{t('imports.balanceDiffersText', { statement: money(statement), moneta: money(moneta) })}</p>
      <p className="mt-2">{t('imports.balanceDiffersHint')}</p>
    </Message>
  )
}
