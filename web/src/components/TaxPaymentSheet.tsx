import { ExternalLinkIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormSheet, SheetForm } from '@/components/FormSheet'
import { TaxIcon } from '@/components/Mark'
import { SelectField } from '@/components/SelectField'
import { Button } from '@/components/ui/button'
import type { Person } from '@/lib/accounts'
import { formatDate, formatMoney } from '@/lib/format'
import { TAX_KINDS, type TaxChoice, type TaxPayment } from '@/lib/tax'

type Props = {
  payment: TaxPayment
  /** What it counts as now. Missing: Moneta does not know. */
  choice?: TaxChoice
  people: Person[]
  onSave: (choice: TaxChoice) => Promise<unknown>
  onOpenPayment?: () => void
}

/** What one payment counts as for the tax refund, and whom it was for. */
export function TaxPaymentSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('tax.title')}>
      <TaxPaymentForm {...form} />
    </FormSheet>
  )
}

function TaxPaymentForm({ payment, choice, people, onSave, onOpenPayment }: Props) {
  const { t, i18n } = useTranslation()
  const [kind, setKind] = useState(choice?.kind)
  const [person, setPerson] = useState(choice?.person)
  const [tried, setTried] = useState(false)
  const counts = kind !== undefined && kind !== 'none'
  const { who, description, date, amount } = payment

  async function save() {
    setTried(true)
    if (kind === undefined || (counts && person === undefined)) return
    await onSave(counts ? { kind, person } : { kind: 'none' })
  }

  return (
    <SheetForm
      onSubmit={save}
      submit={t('common.save')}
      more={
        onOpenPayment && (
          <Button type="button" variant="ghost" className="mt-6 -ml-4" onClick={onOpenPayment}>
            <ExternalLinkIcon aria-hidden />
            {t('tax.openPayment')}
          </Button>
        )
      }
    >
      <div>
        <p className="text-lg wrap-break-word">{who || description || t('transactions.noName')}</p>
        <p className="text-4xl font-light tracking-tight tabular-nums">{formatMoney(Math.abs(amount), i18n.language)}</p>
        <p className="mt-1 text-sm text-muted-foreground">
          {[amount < 0 && t('tax.cameBack'), formatDate(date, i18n.language), who && description].filter(Boolean).join(' · ')}
        </p>
      </div>
      <SelectField
        label={t('tax.countsAs')}
        placeholder={t('tax.chooseKind')}
        hint={kind && t(`tax.hints.${kind}`)}
        error={tried && kind === undefined ? t('tax.chooseKind') : undefined}
        options={[
          { value: 'none' as const, label: t('tax.none') },
          ...TAX_KINDS.map((value) => ({ value, label: t(`tax.kinds.${value}`), icon: <TaxIcon kind={value} /> })),
        ]}
        value={kind}
        onValueChange={setKind}
      />
      {counts && (
        <SelectField
          label={t('tax.forWhom')}
          placeholder={t('tax.choosePerson')}
          hint={t(kind === 'health' || kind === 'learning' ? 'tax.forWhomHint' : 'tax.ownHint')}
          error={tried && person === undefined ? t('tax.choosePerson') : undefined}
          options={people.map(({ id, name }) => ({ value: id, label: name }))}
          value={person}
          onValueChange={setPerson}
        />
      )}
    </SheetForm>
  )
}
