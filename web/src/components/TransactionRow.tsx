import { cn } from 'cn'
import { ArrowLeftIcon, ArrowRightIcon, CheckIcon, ChevronDownIcon, RepeatIcon, StickyNoteIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { CategoryMark, DebtMark, TransferMark } from '@/components/Mark'
import { TagChips } from '@/components/TagChip'
import type { CategoryView } from '@/lib/categories'
import { type Debt, partOf } from '@/lib/debts'
import { formatMoney } from '@/lib/format'
import type { Tag } from '@/lib/tags'
import type { Transaction } from '@/lib/transactions'

type Props = {
  transaction: Transaction
  category?: CategoryView
  /** For a transfer: the name of the account on the other side. It stands in the place of the category. */
  other?: string
  /** For a payment of a debt: its name stands in the place of the category. */
  debt?: Pick<Debt, 'id' | 'kind' | 'name'>
  /** The list shows both sides of a transfer as one line, so its amount is neither in nor out. */
  whole?: boolean
  tags?: Pick<Tag, 'name' | 'color'>[]
  /** The name of its account, when the list shows more than one. */
  account?: string
  /** Its list of categories is open. */
  choosing?: boolean
  onOpen: () => void
  /** Gets the button, for the list of categories to open at it. */
  onChooseCategory: (button: HTMLElement) => void
  /** Its TransactionMenu, where there is room for it: not in a narrow list. Null keeps the room empty. */
  menu?: ReactNode
  /** People choose several payments: pressing the row does only that. Without `onTick` this one cannot be chosen. */
  tick?: { on: boolean; onTick?: () => void }
}

/**
 * A payment in a list. Pressing it opens the payment, pressing the category changes only that. In a narrow
 * list, as on phones, the category has a line of its own, as wide as a thumb needs.
 */
export function TransactionRow(props: Props) {
  const { transaction, category, other, debt, whole, account, choosing = false, onOpen, onChooseCategory, menu, tags = [], tick } = props
  const { t, i18n } = useTranslation()
  const { who, description, amount, fee, note, series } = transaction
  const name = who || description || t('transactions.noName')
  const details = [who && description, account].filter(Boolean)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const place =
    'col-span-2 col-start-2 row-start-3 flex items-center gap-2 text-left text-sm leading-snug @min-[38rem]:col-span-1 @min-[38rem]:col-start-3 @min-[38rem]:row-start-1 @min-[38rem]:px-3 @min-[38rem]:py-1.5'

  return (
    <li className="@container -mx-3">
      <div
        className={cn(
          'relative grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-4 rounded-2xl px-3 py-2 transition-colors hover:bg-accent',
          tick?.on && 'bg-accent',
          menu || menu === null
            ? '@min-[38rem]:grid-cols-[auto_minmax(0,1fr)_minmax(11.75rem,0.7fr)_5.75rem_1.5rem] @min-[38rem]:gap-x-3'
            : '@min-[38rem]:grid-cols-[auto_minmax(0,1fr)_minmax(11.75rem,0.7fr)_6.5rem]',
        )}
      >
        <div className="row-span-2 self-start @min-[38rem]:row-span-1 @min-[38rem]:self-center">
          {tick ? <Tick {...tick} /> : debt ? <DebtMark debt={debt} /> : other === undefined ? <CategoryMark category={category} /> : <TransferMark />}
        </div>
        {/* In a narrow list the name shares its line with the amount, and the details get the whole next one. */}
        <div className="min-w-0 wrap-break-word @max-[38rem]:contents">
          {/* The whole row opens the payment: the button is stretched over it, under the category. */}
          <button
            type="button"
            {...(tick && { role: 'checkbox', 'aria-checked': tick.on, disabled: !tick.onTick })}
            onClick={tick ? tick.onTick : onOpen}
            className="min-w-0 text-left wrap-anywhere outline-none after:absolute after:inset-0 after:rounded-2xl focus-visible:after:ring-3 focus-visible:after:ring-ring"
          >
            {name}
          </button>
          <div className="col-span-2 col-start-2 row-start-2 min-w-0 text-sm">
            {(details.length > 0 || series) && (
              <p className="text-muted-foreground">
                {series && (
                  <>
                    <RepeatIcon aria-hidden className="mr-1.5 inline size-3.5 align-[-0.125em]" />
                    <span className="sr-only">{t('recurring.one')}: </span>
                  </>
                )}
                {details.join(' · ')}
              </p>
            )}
            {note && (
              <p className="flex items-center gap-1.5">
                <StickyNoteIcon aria-hidden className="size-3.5 shrink-0" />
                <span className="sr-only">{t('transactions.note')}:</span>
                <span className="truncate">{note}</span>
              </p>
            )}
            {tags.length > 0 && (
              <div className="mt-1">
                <TagChips tags={tags} />
              </div>
            )}
          </div>
        </div>
        {debt ? (
          <p className={cn(place, '@max-[38rem]:mt-1')}>
            <span className="min-w-0 wrap-break-word">
              <span className="sr-only">{t('debts.one')}: </span>
              {partOf(transaction) === 'interest' ? t('debts.interestOf', { debt: debt.name }) : debt.name}
            </span>
          </p>
        ) : other !== undefined ? (
          <p className={cn(place, '@max-[38rem]:mt-1')}>
            {amount > 0 && !whole ? (
              <ArrowLeftIcon aria-hidden className="size-4 shrink-0" />
            ) : (
              <ArrowRightIcon aria-hidden className="size-4 shrink-0" />
            )}
            <span className="min-w-0 wrap-break-word">
              <span className="sr-only">{t(amount > 0 && !whole ? 'transfers.from' : 'transfers.to')}: </span>
              {other}
            </span>
          </p>
        ) : tick ? (
          <p className={cn(place, '@max-[38rem]:mt-1', !category && 'text-muted-foreground')}>
            {category?.path ?? t('transactions.noCategory')}
          </p>
        ) : (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-expanded={choosing}
            onClick={(e) => onChooseCategory(e.currentTarget)}
            className={cn(
              place,
              'relative min-h-11 rounded-xl outline-none transition-colors hover:bg-secondary focus-visible:ring-3 focus-visible:ring-ring aria-expanded:bg-secondary',
              // What still needs a choice looks like a button; what has one is quiet.
              category ? '@max-[38rem]:-mb-1' : 'bg-secondary px-3 font-medium @max-[38rem]:mt-2',
            )}
          >
            <span className="min-w-0 flex-1 wrap-break-word">{category?.path ?? t('transactions.chooseCategory')}</span>
            <span className="sr-only">{t('transactions.categoryOf', { name })}</span>
            <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
          </button>
        )}
        <div className="col-start-3 row-start-1 self-start text-right tabular-nums @min-[38rem]:col-start-4 @min-[38rem]:self-center">
          {whole ? (
            <p className="text-muted-foreground">{money(Math.abs(amount))}</p>
          ) : (
            <p className={amount > 0 ? 'text-positive' : undefined}>
              {amount > 0 && '+'}
              {money(amount)}
            </p>
          )}
          {!!fee && <p className="text-sm text-muted-foreground">{t('imports.fee', { amount: money(fee) })}</p>}
        </div>
        {menu && <div className="-ml-2 hidden @min-[38rem]:block">{menu}</div>}
      </div>
    </li>
  )
}

/** Stands in the place of the picture, as large as it, so nothing moves. The button of the row says the same. */
function Tick({ on, onTick }: NonNullable<Props['tick']>) {
  return (
    <span aria-hidden className="grid size-10 place-items-center">
      <span
        className={cn(
          'grid size-6 place-items-center rounded-full border-2 transition-colors',
          on ? 'border-primary bg-primary text-primary-foreground' : 'border-muted-foreground',
          !onTick && 'border-dashed opacity-50',
        )}
      >
        {on && <CheckIcon strokeWidth={3} className="size-3.5" />}
      </span>
    </span>
  )
}
