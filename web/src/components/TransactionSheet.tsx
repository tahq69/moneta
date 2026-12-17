import { ArrowLeftRightIcon, ChevronDownIcon, HandCoinsIcon, ListChecksIcon, PencilIcon, ReceiptEuroIcon, RepeatIcon, SparklesIcon, Trash2Icon, Undo2Icon, UnlinkIcon } from 'lucide-react'
import { type ReactNode, useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryField } from '@/components/CategoryField'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { DebtMark, SeriesMark, TransferMark } from '@/components/Mark'
import { TagsField } from '@/components/TagsField'
import type { TransactionActions } from '@/components/TransactionMenu'
import { Button } from '@/components/ui/button'
import { Field, FieldLabel } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import type { Category } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDate, formatDateTime, formatMoney } from '@/lib/format'
import type { Series } from '@/lib/recurring'
import type { Tag, TagFields } from '@/lib/tags'
import { type OtherSide, paymentName, type Transaction, type TransactionFields } from '@/lib/transactions'

type Props = Partial<TransactionActions> & {
  transaction: Transaction
  /** The name of its account. */
  account: string
  /** For a transfer: the name of the account on the other side, and what became of the payment there. */
  other?: { name: string; side: OtherSide }
  /** For a payment of a debt. */
  debt?: Pick<Debt, 'id' | 'kind' | 'name'>
  onOpenDebt?: (debt: number) => void
  /** The recurring payment it is one of. It has a category too. */
  series?: Pick<Series, 'id' | 'name' | 'every'>
  onOpenSeries?: (series: number) => void
  categories: Category[]
  recent: number[]
  tags?: Tag[]
  /** Makes a tag. Missing: this place has no tags. */
  onNewTag?: (fields: TagFields) => Promise<Tag>
  onSave: (fields: TransactionFields) => Promise<unknown>
}

/** Everything about one payment. Only the category, the tags and the note can be changed: the rest is what the bank says. */
export function TransactionSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('transactions.one')}>
      <TransactionForm {...form} />
    </FormSheet>
  )
}

function TransactionForm({ transaction, account, other, debt, onOpenDebt, series, onOpenSeries, categories, recent, tags = [], onNewTag, onSave, ...given }: Props) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const [category, setCategory] = useState(transaction.category)
  const [note, setNote] = useState(transaction.note ?? '')
  const [tagged, setTagged] = useState(() => transaction.tags?.map((tag) => tag.id) ?? [])
  const { amount, fee, by, mirror, own, counted } = transaction
  // What a count found follows the count: there is nothing to do with it, only with the count.
  const actions: typeof given = counted === undefined ? given : {}
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const name = paymentName(transaction, t)
  const interest = transaction.debt?.interest ?? 0

  const facts = [
    ['date', formatDate(transaction.date, i18n.language)],
    ['time', transaction.time && formatDateTime(transaction.time, i18n.language)],
    ['account', account],
    ['description', transaction.who && transaction.description],
    ['reference', transaction.reference],
    ['fee', fee && money(fee)],
    ['file', transaction.file],
    ['origin', own ? t('cash.written') : undefined],
  ].filter((fact) => fact[1])

  // Who chose it is only true until it is changed here.
  const origin =
    by && category === transaction.category && !(counted !== undefined && other)
      ? by.source === 'match'
        ? t('transfers.byMatch')
        : by.source === 'rule'
          ? t(other || debt ? 'transfers.byRule' : 'transactions.byRule', { rule: by.rule })
          : t(other ? 'transfers.byHand' : debt ? 'debts.byHand' : 'transactions.byHand')
      : undefined
  const ruled = (transaction.tags ?? []).flatMap(({ id, by: who }) => (who.source === 'rule' ? [{ id, rule: who.rule }] : []))
  const tagHint = ruled.some((tag) => !tagged.includes(tag.id))
    ? t('tags.notAgain')
    : [...new Set(ruled.map(({ rule }) => rule))].map((rule) => t('tags.byRule', { rule })).join(' ')
  const button = (Icon: typeof Undo2Icon, label: string, onClick: () => void) => (
    <Button type="button" variant="ghost" onClick={onClick}>
      <Icon aria-hidden />
      {t(label)}
    </Button>
  )
  const transferButton =
    actions.onTransfer &&
    button(ArrowLeftRightIcon, other ? 'transfers.change' : 'transfers.title', () => actions.onTransfer!(transaction))
  const debtButton =
    amount < 0 &&
    actions.onDebt &&
    button(HandCoinsIcon, debt ? 'debts.changePayment' : 'debts.paymentOf', () => actions.onDebt!(transaction))
  const seriesButton =
    !debt &&
    !mirror &&
    actions.onSeries &&
    button(RepeatIcon, series ? 'recurring.changeWhich' : 'recurring.one', () => actions.onSeries!(transaction))
  const { seriesBy } = transaction
  const taxButton = actions.onTax && button(ReceiptEuroIcon, 'tax.title', () => actions.onTax!(transaction))
  const ruleButton =
    by?.source === 'rule'
      ? origin && actions.onOpenRule && button(ListChecksIcon, 'transactions.openRule', () => actions.onOpenRule!(by.id))
      : actions.onMakeRule &&
        button(SparklesIcon, 'transactions.makeRule', () => actions.onMakeRule!({ ...transaction, category }))

  return (
    <SheetForm
      onSubmit={() => onSave({ category, note: note.trim() || undefined, ...(onNewTag && { tags: tagged }) })}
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
        {counted !== undefined && (
          <p className="mt-3 text-sm text-pretty text-muted-foreground">
            {t(amount < 0 ? 'cash.countMissing' : 'cash.countExtra', {
              amount: money(counted),
              date: formatDate(transaction.date, i18n.language),
            })}
          </p>
        )}
        {(own || counted !== undefined) && (
          <div className="mt-2 -ml-4 flex flex-wrap">
            {own && actions.onEdit && button(PencilIcon, 'cash.change', () => actions.onEdit!(transaction))}
            {given.onDelete &&
              button(Trash2Icon, own ? 'cash.delete' : 'cash.removeCount', () => given.onDelete!(transaction))}
          </div>
        )}
      </div>
      {debt ? (
        <Instead
          mark={<DebtMark debt={debt} />}
          title={t('debts.paymentOf')}
          lines={[
            [t('debts.one'), debt.name],
            [t('debts.paidBack'), money(Math.abs(amount) - interest)],
            [t('debts.ofInterest'), interest > 0 && money(interest)],
          ]}
          text={origin}
        >
          {debtButton}
          {actions.onNotDebt && button(UnlinkIcon, 'debts.removePayment', () => actions.onNotDebt!(transaction))}
          {ruleButton}
          {onOpenDebt && button(ListChecksIcon, 'debts.openOne', () => onOpenDebt(debt.id))}
        </Instead>
      ) : other ? (
        <Instead
          mark={<TransferMark />}
          title={t('transfers.title')}
          lines={[
            [t('transfers.from'), amount < 0 ? account : other.name],
            [t('transfers.to'), amount < 0 ? other.name : account],
          ]}
          text={[mirror ? t('transfers.mirror') : t(`transfers.sides.${other.side}`), origin].filter(Boolean).join(' ')}
        >
          {!mirror && (
            <>
              {transferButton}
              {actions.onNotTransfer && button(UnlinkIcon, 'transfers.remove', () => actions.onNotTransfer!(transaction))}
              {ruleButton}
              {!series && seriesButton}
            </>
          )}
        </Instead>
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
          {debtButton}
          {!series && seriesButton}
          {taxButton}
          {origin &&
            by?.source === 'manual' &&
            actions.onRelease &&
            button(Undo2Icon, 'transactions.release', () => actions.onRelease!(transaction))}
        </div>
      </div>
      )}
      {series && (
        <Instead
          mark={<SeriesMark />}
          title={t('recurring.one')}
          lines={[
            [t('recurring.name'), series.name],
            [t('recurring.howOften'), t(`recurring.every.${series.every}`)],
          ]}
          text={seriesBy?.source === 'rule' ? t('recurring.byRule', { rule: seriesBy.rule }) : t('transactions.byHand')}
        >
          {onOpenSeries && button(ListChecksIcon, 'recurring.openOne', () => onOpenSeries(series.id))}
          {seriesButton}
          {actions.onNotSeries && button(UnlinkIcon, 'recurring.remove', () => actions.onNotSeries!(transaction))}
        </Instead>
      )}
      {onNewTag && !mirror && (
        <TagsField
          label={t('tags.optional')}
          hint={tagHint || undefined}
          tags={tags}
          value={tagged}
          onValueChange={setTagged}
          onNew={onNewTag}
          about={`${name} · ${money(amount)}`}
        />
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

type InsteadProps = {
  mark: ReactNode
  title: string
  lines: [name: string, value: string | false][]
  text?: string
  children: ReactNode
}

/** What stands in the place of a category, or beside it: where the money went, which debt was paid, what it is one of. */
function Instead({ mark, title, lines, text, children }: InsteadProps) {
  return (
    <div>
      <div className="flex gap-4">
        {mark}
        <div className="min-w-0 flex-1">
          <p className="font-medium">{title}</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 wrap-anywhere">
            {lines.map(
              ([name, value]) =>
                value && (
                  <div key={name} className="contents">
                    <dt className="text-muted-foreground">{name}</dt>
                    <dd className="tabular-nums">{value}</dd>
                  </div>
                ),
            )}
          </dl>
          {text && <p className="mt-3 text-sm text-pretty text-muted-foreground">{text}</p>}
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
