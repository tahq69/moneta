import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { Message } from '@/components/Message'
import { RadioList } from '@/components/RadioList'
import { Button } from '@/components/ui/button'
import { formatDate, formatMoney } from '@/lib/format'
import type { PairCheck, Transaction } from '@/lib/transactions'

type Props = {
  /** Those that still wait for an answer. */
  checks: PairCheck[]
  accountOf: (id: number) => string
  /** The payment on the other side. Without it: it is not a transfer. */
  onAnswer: (check: PairCheck, other?: Transaction) => Promise<unknown>
}

/** Payments that may be one transfer, for people to say yes or no. Moneta asks only when it is not sure. */
export function PairChecksSheet({ open, onClose, checks, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('transfers.checksTitle')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        {checks.length === 0 ? (
          <Message tone="positive" title={t('transfers.checksDone')}>
            {t('transfers.checksDoneHint')}
          </Message>
        ) : (
          <>
            <p className="text-pretty text-muted-foreground">{t('transfers.checksText')}</p>
            {checks.map((check) => (
              <Check key={check.id} check={check} {...props} />
            ))}
          </>
        )}
      </div>
    </FormSheet>
  )
}

function Check({ check, accountOf, onAnswer }: Pick<Props, 'accountOf' | 'onAnswer'> & { check: PairCheck }) {
  const { t, i18n } = useTranslation()
  const { payment, candidates } = check
  const [other, setOther] = useState(candidates.length === 1 ? candidates[0].id : undefined)
  const [pending, setPending] = useState(false)
  const amount = formatMoney(Math.abs(payment.amount), i18n.language)
  const about = (x: Transaction) =>
    [formatDate(x.date, i18n.language), x.who, x.description].filter(Boolean).join(' · ')

  async function answer(chosen?: Transaction) {
    setPending(true)
    await onAnswer(check, chosen)
    setPending(false)
  }

  return (
    <section aria-label={`${payment.who || payment.description || t('transactions.noName')}, ${amount}`} className="flex flex-col gap-4">
      <p className="text-3xl font-light tracking-tight tabular-nums">{amount}</p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-3">
        <Side label={t('transfers.from')} account={accountOf(payment.account)} about={about(payment)} />
        {candidates.length === 1 && (
          <Side label={t('transfers.to')} account={accountOf(candidates[0].account)} about={about(candidates[0])} />
        )}
      </dl>
      {candidates.length > 1 && (
        <RadioList
          label={t('transfers.cameIn')}
          options={candidates.map((x) => ({ value: x.id, title: accountOf(x.account), detail: about(x) }))}
          value={other}
          onValueChange={setOther}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          disabled={pending || other === undefined}
          onClick={() => void answer(candidates.find((x) => x.id === other))}
        >
          {t('transfers.yes')}
        </Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={() => void answer()}>
          {t('transfers.no')}
        </Button>
      </div>
    </section>
  )
}

function Side({ label, account, about }: { label: string; account: string; about: string }) {
  return (
    <div className="contents">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="min-w-0 wrap-anywhere">
        {account}
        <span className="block text-sm text-muted-foreground">{about}</span>
      </dd>
    </div>
  )
}
