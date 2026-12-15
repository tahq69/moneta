import { ChevronDownIcon, ListChecksIcon, SparklesIcon, Undo2Icon } from 'lucide-react'
import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import type { TransactionActions } from '@/components/TransactionMenu'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import type { Category } from '@/lib/categories'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import type { Transaction, TransactionFields } from '@/lib/transactions'

type Props = Partial<TransactionActions> & {
  transaction: Transaction
  /** The name of its account. */
  account: string
  categories: Category[]
  recent: number[]
  onSave: (fields: TransactionFields) => Promise<unknown>
}

/** Everything about one payment. Only the category and the note can be changed: the rest is what the bank says. */
export function TransactionSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('transactions.one')}>
      <TransactionForm {...form} />
    </FormSheet>
  )
}

function TransactionForm({ transaction, account, categories, recent, onSave, ...actions }: Props) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [category, setCategory] = useState(transaction.category)
  const [note, setNote] = useState(transaction.note ?? '')
  const { amount, fee, by } = transaction
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const name = transaction.who || transaction.description || t('transactions.noName')

  const facts = [
    ['date', formatDate(transaction.date, i18n.language)],
    ['time', transaction.time && formatDateTime(transaction.time, i18n.language)],
    ['account', account],
    ['description', transaction.who && transaction.description],
    ['reference', transaction.reference],
    ['fee', fee && money(fee)],
    ['file', transaction.file],
  ].filter((fact) => fact[1])

  // Who chose it is only true until it is changed here.
  const origin =
    by && category === transaction.category
      ? by.source === 'rule'
        ? t('transactions.byRule', { rule: by.rule })
        : t('transactions.byHand')
      : undefined

  return (
    <SheetForm
      onSubmit={() => onSave({ category, note: note.trim() || undefined })}
      submit={t('common.save')}
      more={
        <>
          <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
            {facts.map(([fact, value]) => (
              <div key={fact} className="contents">
                <dt className="text-muted-foreground">{t(`transactions.facts.${fact}`)}</dt>
                <dd className="text-right wrap-anywhere tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {transaction.raw && <Raw lines={transaction.raw} />}
        </>
      }
    >
      <div>
        <p className="text-lg wrap-break-word">{name}</p>
        <p className={`text-4xl font-light tracking-tight tabular-nums ${amount > 0 ? 'text-positive' : ''}`}>
          {amount > 0 && '+'}
          {money(amount)}
        </p>
      </div>
      <div>
        <CategoryField
          label={t('transactions.category')}
          placeholder={t('transactions.chooseCategory')}
          hint={origin}
          categories={categories}
          recent={recent}
          first={amount > 0 ? 'income' : 'spending'}
          about={`${name} · ${money(amount)}`}
          value={category}
          onValueChange={(value) => typeof value === 'number' && setCategory(value)}
        />
        <div className="mt-1 -ml-4 flex flex-col items-start">
          {origin && by?.source === 'rule' && actions.onOpenRule && (
            <Button type="button" variant="ghost" onClick={() => actions.onOpenRule!(by.id)}>
              <ListChecksIcon aria-hidden />
              {t('transactions.openRule')}
            </Button>
          )}
          {by?.source !== 'rule' && actions.onMakeRule && (
            <Button type="button" variant="ghost" onClick={() => actions.onMakeRule!({ ...transaction, category })}>
              <SparklesIcon aria-hidden />
              {t('transactions.makeRule')}
            </Button>
          )}
          {origin && by?.source === 'manual' && actions.onRelease && (
            <Button type="button" variant="ghost" onClick={() => actions.onRelease!(transaction)}>
              <Undo2Icon aria-hidden />
              {t('transactions.release')}
            </Button>
          )}
        </div>
      </div>
      <Field>
        <FieldLabel htmlFor={id}>{t('transactions.noteOptional')}</FieldLabel>
        <Textarea
          id={id}
          maxLength={500}
          placeholder={t('transactions.notePlaceholder')}
          className="px-4"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
    </SheetForm>
  )
}

/** The line as the bank wrote it, for when something looks wrong. */
function Raw({ lines }: { lines: NonNullable<Transaction['raw']> }) {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  return (
    <div className="mt-6">
      <Button type="button" variant="ghost" className="-ml-4" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('transactions.raw')}
        <ChevronDownIcon aria-hidden className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </Button>
      {open && (
        <dl className="mt-2 flex flex-col gap-2 text-sm">
          {lines.map(([name, value], i) => (
            <div key={i}>
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="wrap-anywhere">{value || '–'}</dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  )
}
