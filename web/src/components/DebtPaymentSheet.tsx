import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DebtField } from '@/components/DebtField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { MoneyField } from '@/components/MoneyField'
import { RadioList } from '@/components/RadioList'
import { Button } from '@/components/ui/button'
import { type Debt, DEBT_PARTS, debtInText, monthlyInterest, partOf } from '@/lib/debts'
import { formatDate, formatMoney } from '@/lib/format'
import type { DebtLink, Transaction } from '@/lib/transactions'

type Props = {
  transaction: Transaction
  /** The name of its account. */
  account: string
  debts: Debt[]
  /** There are no debts yet: the page of debts is the place to add one. */
  onOpenDebts: () => void
  onSave: (debt: DebtLink) => Promise<unknown>
}

/** Says that a payment pays a debt back, which one, and how much of it was only interest. Only about this payment. */
export function DebtPaymentSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('debts.paymentOf')}>
      <DebtPaymentForm {...form} />
    </FormSheet>
  )
}

function DebtPaymentForm({ transaction, account, debts, onOpenDebts, onSave }: Props) {
  const { t, i18n } = useTranslation()
  const { who, description, date, debt: now } = transaction
  const amount = Math.abs(transaction.amount)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const open = debts.filter((d) => !d.closed)

  /** How much of it is interest, if the payment does not say it. */
  const guess = (id?: number) => {
    const debt = debts.find((d) => d.id === id)
    return debt ? Math.min(amount, monthlyInterest(debt)) : 0
  }
  const [debt, setDebt] = useState(now?.id ?? (debtInText(debts, transaction) ?? (open.length === 1 ? open[0] : undefined))?.id)
  const [part, setPart] = useState(now ? partOf(transaction) : guess(debt) ? 'both' : 'principal')
  const [interest, setInterest] = useState<number | undefined>(now?.interest || guess(debt))
  const [tried, setTried] = useState(false)
  // The field writes its own text: another debt brings another guess.
  const [round, setRound] = useState(0)

  const share = part === 'both' ? interest : part === 'interest' ? amount : 0
  const wrong = share === undefined || share < 0 || share > amount

  async function save() {
    setTried(true)
    if (debt !== undefined && !wrong) await onSave({ id: debt, interest: share })
  }

  const head = (
    <div>
      <p className="text-lg wrap-break-word">{who || description || t('transactions.noName')}</p>
      <p className="text-4xl font-light tracking-tight tabular-nums">{money(amount)}</p>
      <p className="mt-2 text-sm text-muted-foreground">
        {[account, formatDate(date, i18n.language), who && description].filter(Boolean).join(' · ')}
      </p>
    </div>
  )
  if (debts.length === 0) {
    return (
      <div className="flex flex-col items-start gap-6 px-5 pt-1 pb-8 md:px-7">
        {head}
        <p className="text-pretty">{t('debts.noneToChoose')}</p>
        <Button type="button" onClick={onOpenDebts}>
          {t('debts.openDebts')}
        </Button>
      </div>
    )
  }
  return (
    <SheetForm onSubmit={save} submit={t('common.save')}>
      {head}
      <DebtField
        label={t('debts.which')}
        error={tried && debt === undefined ? t('debts.need') : undefined}
        debts={debts}
        value={debt}
        onValueChange={(next) => {
          if (typeof next !== 'number') return
          setDebt(next)
          setInterest(guess(next))
          setRound(round + 1)
          if (!guess(next) && part === 'both') setPart('principal')
        }}
      />
      <RadioList
        label={t('debts.whatIsIt')}
        options={DEBT_PARTS.map((value) => ({
          value,
          title: t(`debts.parts.${value}`),
          detail: t(`debts.partHints.${value}`),
        }))}
        value={part}
        onValueChange={setPart}
      />
      {part === 'both' && (
        <MoneyField
          key={round}
          label={t('debts.interestPart')}
          hint={t('debts.interestPartHint')}
          error={wrong ? t('debts.interestTooMuch', { amount: money(amount) }) : undefined}
          value={interest}
          onValueChange={setInterest}
        />
      )}
      <p aria-live="polite" className="text-pretty text-muted-foreground empty:hidden">
        {!wrong && (share < amount ? t('debts.makesSmaller', { amount: money(amount - share) }) : t('debts.onlyInterest'))}
      </p>
    </SheetForm>
  )
}
