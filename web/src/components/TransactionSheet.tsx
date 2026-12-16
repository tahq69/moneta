import { ArrowLeftRightIcon, ChevronDownIcon, ListChecksIcon, SparklesIcon, Undo2Icon, UnlinkIcon } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { TransferMark } from '@/components/Mark'
import type { TransactionActions } from '@/components/TransactionMenu'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import type { Category } from '@/lib/categories'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import type { OtherSide, Transaction, TransactionFields } from '@/lib/transactions'

type Props = Partial<TransactionActions> & {
  transaction: Transaction
  /** The name of its account. */
  account: string
  /** For a transfer: the name of the account on the other side, and what became of the payment there. */
  other?: { name: string; side: OtherSide }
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

function TransactionForm({ transaction, account, other, categories, recent, onSave, ...actions }: Props) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [category, setCategory] = useState(transaction.category)
  const [note, setNote] = useState(transaction.note ?? '')
  const { amount, fee, by, mirror } = transaction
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
      ? by.source === 'match'
        ? t('transfers.byMatch')
        : by.source === 'rule'
          ? t(other ? 'transfers.byRule' : 'transactions.byRule', { rule: by.rule })
          : t(other ? 'transfers.byHand' : 'transactions.byHand')
      : undefined
  const button = (Icon: typeof Undo2Icon, label: string, onClick: () => void) => (
    <Button type="button" variant="ghost" onClick={onClick}>
      <Icon aria-hidden />
      {t(label)}
    </Button>
  )
  const transferButton =
    actions.onTransfer &&
    button(ArrowLeftRightIcon, other ? 'transfers.change' : 'transfers.title', () => actions.onTransfer!(transaction))
  const ruleButton =
    by?.source === 'rule'
      ? origin && actions.onOpenRule && button(ListChecksIcon, 'transactions.openRule', () => actions.onOpenRule!(by.id))
      : actions.onMakeRule &&
        button(SparklesIcon, 'transactions.makeRule', () => actions.onMakeRule!({ ...transaction, category }))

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
      {other ? (
        <Moved
          from={amount < 0 ? account : other.name}
          to={amount < 0 ? other.name : account}
          side={mirror ? t('transfers.mirror') : t(`transfers.sides.${other.side}`)}
          origin={origin}
        >
          {!mirror && (
            <>
              {transferButton}
              {actions.onNotTransfer && button(UnlinkIcon, 'transfers.remove', () => actions.onNotTransfer!(transaction))}
              {ruleButton}
            </>
          )}
        </Moved>
      ) : (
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
          {ruleButton}
          {transferButton}
          {origin &&
            by?.source === 'manual' &&
            actions.onRelease &&
            button(Undo2Icon, 'transactions.release', () => actions.onRelease!(transaction))}
        </div>
      </div>
      )}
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

type MovedProps = { from: string; to: string; side: string; origin?: string; children: ReactNode }

/** Where the money of a transfer went, in the place of a category. */
function Moved({ from, to, side, origin, children }: MovedProps) {
  const { t } = useTranslation()
  return (
    <div>
      <div className="flex gap-4">
        <TransferMark />
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t('transfers.title')}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 wrap-anywhere">
            <dt className="text-muted-foreground">{t('transfers.from')}</dt>
            <dd>{from}</dd>
            <dt className="text-muted-foreground">{t('transfers.to')}</dt>
            <dd>{to}</dd>
          </dl>
          <p className="mt-3 text-sm text-pretty text-muted-foreground">{[side, origin].filter(Boolean).join(' ')}</p>
        </div>
      </div>
      <div className="mt-2 -ml-4 flex flex-col items-start">{children}</div>
    </div>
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
