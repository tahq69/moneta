import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { DateField } from '@/components/DateField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { DebtIcon } from '@/components/Mark'
import { Message } from '@/components/Message'
import { MoneyField } from '@/components/MoneyField'
import { PercentField } from '@/components/PercentField'
import { SelectField } from '@/components/SelectField'
import { TextField } from '@/components/TextField'
import { Button } from '@/components/ui/button'
import { type Debt, DEBT_KINDS, type DebtFields, isEndless } from '@/lib/debts'

type Props = {
  /** The debt to change. Without it the sheet makes a new one. */
  debt?: Debt
  /** What is known about a new one already, from a payment of it. */
  start?: Partial<Pick<DebtFields, 'lender' | 'reference'>>
  /** "2026-03-05" */
  today: string
  onSave: (fields: DebtFields) => Promise<unknown>
  /** It is paid off, or after all not. */
  onClosed?: (closed: boolean) => void
  onDelete?: () => void
}

const DAYS = Array.from({ length: 31 }, (_, i) => i + 1)

/** Makes or changes a debt. What is left to pay follows its payments from the day that is given here. */
export function DebtSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.debt ? 'debts.one' : 'debts.new')}>
      <DebtForm {...form} />
    </FormSheet>
  )
}

function DebtForm({ debt, start, today, onSave, onClosed, onDelete }: Props) {
  const { t } = useTranslation()
  const [name, setName] = useState(debt?.name ?? '')
  const [kind, setKind] = useState(debt?.kind ?? 'loan')
  const [lender, setLender] = useState(debt?.lender ?? start?.lender ?? '')
  const [reference, setReference] = useState(debt?.reference ?? start?.reference ?? '')
  const [balance, setBalance] = useState<number | undefined>(debt?.balance ?? 0)
  const [asOf, setAsOf] = useState(debt?.asOf ?? today)
  const [rate, setRate] = useState<number | undefined>(debt?.rate ?? 0)
  const [payment, setPayment] = useState<number | undefined>(debt?.payment ?? 0)
  const [day, setDay] = useState(debt?.day ?? 1)
  const [original, setOriginal] = useState<number | undefined>(debt?.original ?? 0)
  const [tried, setTried] = useState(false)

  const endless = !!balance && !!payment && !!rate && isEndless({ left: balance, payment, rate })
  const need = (amount: number | undefined) => (tried && amount !== undefined && amount <= 0 ? t('debts.needAmount') : undefined)

  async function save() {
    setTried(true)
    const left = debt?.closed ? (balance ?? 0) : balance
    if (left === undefined || rate === undefined || !payment || payment < 0 || original === undefined) return
    if (!debt?.closed && left <= 0) return
    await onSave({
      name: name.trim(),
      kind,
      lender: lender.trim(),
      reference: reference.trim(),
      balance: left,
      asOf,
      rate,
      payment,
      day,
      original: original || undefined,
    })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        debt && (
          <div className="mt-8">
            <p className="text-sm text-pretty text-muted-foreground">{t(debt.closed ? 'debts.openHint' : 'debts.closeHint')}</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button type="button" variant="secondary" onClick={() => onClosed?.(!debt.closed)}>
                {t(debt.closed ? 'debts.open' : 'debts.close')}
              </Button>
              <ConfirmDialog
                title={t('debts.deleteTitle', { name: debt.name })}
                text={t('debts.deleteText')}
                action={t('debts.delete')}
                onConfirm={() => onDelete?.()}
              >
                <Button type="button" variant="destructive">
                  {t('debts.delete')}
                </Button>
              </ConfirmDialog>
            </div>
          </div>
        )
      }
    >
      <TextField label={t('debts.name')} hint={t('debts.nameHint')} maxLength={40} autoComplete="off" value={name} onValueChange={setName} />
      <SelectField
        label={t('debts.kind')}
        options={DEBT_KINDS.map((value) => ({ value, label: t(`debts.kinds.${value}`), icon: <DebtIcon kind={value} /> }))}
        value={kind}
        onValueChange={setKind}
      />
      <MoneyField
        label={t('debts.balance')}
        hint={t('debts.balanceHint')}
        error={debt?.closed ? undefined : need(balance)}
        value={balance}
        onValueChange={setBalance}
      />
      <DateField label={t('debts.asOf')} last={today} value={asOf} onValueChange={setAsOf} />
      <MoneyField
        label={t('debts.payment')}
        hint={t('debts.paymentHint')}
        error={need(payment)}
        value={payment}
        onValueChange={setPayment}
      />
      <SelectField
        label={t('debts.day')}
        options={DAYS.map((value) => ({ value, label: t('debts.dayOf', { day: value }) }))}
        value={day}
        onValueChange={setDay}
      />
      <PercentField label={t('debts.rate')} hint={t('debts.rateHint')} value={rate} onValueChange={setRate} />
      {endless && (
        <Message tone="warning" title={t('debts.endless')}>
          {t('debts.endlessHint')}
        </Message>
      )}
      <TextField label={t('debts.lender')} required={false} maxLength={40} autoComplete="off" value={lender} onValueChange={setLender} />
      <TextField
        label={t('debts.reference')}
        hint={t('debts.referenceHint')}
        required={false}
        maxLength={40}
        autoComplete="off"
        value={reference}
        onValueChange={setReference}
      />
      <MoneyField label={t('debts.original')} hint={t('debts.originalHint')} value={original} onValueChange={setOriginal} />
    </SheetForm>
  )
}
