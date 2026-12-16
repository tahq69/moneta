import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { formatDate, formatMoney } from '@/lib/format'
import type { ChainHint } from '@/lib/savings'
import type { TransferTarget } from '@/lib/transactions'

type Props = {
  hint: ChainHint
  accountOf: (account: TransferTarget) => string
  /** One: the money went through an account on its way from one savings account to another. */
  onAnswer: (one: boolean) => Promise<unknown>
}

/** Asks whether two transfers were one move of savings. Until then they make the savings look smaller and larger. */
export function ChainCheck({ hint, accountOf, onAnswer }: Props) {
  const { t, i18n } = useTranslation()
  const [pending, setPending] = useState(false)

  async function answer(one: boolean) {
    setPending(true)
    await onAnswer(one)
    setPending(false)
  }

  return (
    <Message title={t('savings.chainTitle', { amount: formatMoney(hint.in.amount, i18n.language) })}>
      <ul className="my-2 flex flex-col gap-1.5">
        {[hint.out, hint.in].map((move) => (
          <li key={move.id}>
            <span className="block text-muted-foreground">{formatDate(move.date, i18n.language)}</span>
            {accountOf(move.from)} → {accountOf(move.to)}
          </li>
        ))}
      </ul>
      <p>{t('savings.chainText')}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button type="button" disabled={pending} onClick={() => void answer(true)}>
          {t('savings.chainYes')}
        </Button>
        <Button type="button" variant="outline" disabled={pending} onClick={() => void answer(false)}>
          {t('savings.chainNo')}
        </Button>
      </div>
    </Message>
  )
}
