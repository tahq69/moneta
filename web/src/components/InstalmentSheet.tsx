import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DateField } from '@/components/DateField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { MoneyField } from '@/components/MoneyField'
import { Button } from '@/components/ui/button'
import { type Instalment, type InstalmentFields, totalOf } from '@/lib/debts'
import { formatDate, formatMoney } from '@/lib/format'

type Props = {
  /** The line to change. Without it the sheet makes a new one. */
  instalment?: Instalment
  /** The day a new one begins with. */
  date: string
  onSave: (fields: InstalmentFields) => Promise<unknown>
  onDelete?: () => void
}

/** One line of the lender's schedule. What is left after it is worked out from all lines. */
export function InstalmentSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t(form.instalment ? 'schedule.one' : 'schedule.new')}>
      <InstalmentForm {...form} />
    </FormSheet>
  )
}

const PARTS = ['principal', 'interest', 'fee'] as const

function InstalmentForm({ instalment, date: start, onSave, onDelete }: Props) {
  const { t, i18n } = useTranslation()
  const [date, setDate] = useState(instalment?.date ?? start)
  const [amounts, setAmounts] = useState<Record<(typeof PARTS)[number], number | undefined>>({
    principal: instalment?.principal ?? 0,
    interest: instalment?.interest ?? 0,
    fee: instalment?.fee ?? 0,
  })
  const [tried, setTried] = useState(false)
  const { principal, interest, fee } = amounts
  const good = principal !== undefined && interest !== undefined && fee !== undefined && Math.min(principal, interest, fee) >= 0
  const fields = good ? { date, principal, interest, fee } : undefined
  const money = (cents: number) => formatMoney(cents, i18n.language)

  return (
    <SheetForm
      submit={t('common.save')}
      onSubmit={async () => {
        setTried(true)
        if (fields && totalOf(fields) > 0) await onSave(fields)
      }}
      more={
        onDelete && (
          <Button type="button" variant="destructive" className="mt-8" onClick={onDelete}>
            {t('schedule.delete')}
          </Button>
        )
      }
    >
      <div>
        <p className="text-muted-foreground">{t('schedule.total')}</p>
        <p aria-live="polite" className="text-4xl font-light tracking-tight tabular-nums">
          {fields ? money(totalOf(fields)) : '–'}
        </p>
        {instalment && (
          <p className="mt-2 text-sm text-muted-foreground">
            {[
              t(`schedule.states.${instalment.state}`),
              instalment.paid &&
                t('schedule.paidOn', {
                  amount: money(instalment.paid.amount),
                  date: formatDate(instalment.paid.date, i18n.language),
                }),
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        )}
      </div>
      <DateField label={t('schedule.date')} value={date} onValueChange={setDate} />
      {PARTS.map((part) => (
        <MoneyField
          key={part}
          label={t(`schedule.${part}`)}
          hint={part === 'principal' ? t('schedule.principalHint') : undefined}
          error={part === 'principal' && tried && fields && totalOf(fields) === 0 ? t('debts.needAmount') : undefined}
          value={amounts[part]}
          onValueChange={(value) => setAmounts({ ...amounts, [part]: value })}
        />
      ))}
    </SheetForm>
  )
}
