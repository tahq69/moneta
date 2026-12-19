import { ArrowLeftRightIcon, EllipsisIcon, HandCoinsIcon, ListChecksIcon, PencilIcon, ReceiptEuroIcon, RepeatIcon, SparklesIcon, StickyNoteIcon, TagIcon, Trash2Icon, Undo2Icon, UnlinkIcon } from 'lucide-react'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import type { Transaction } from '@/lib/transactions'

/**
 * What can be done with a payment besides choosing its category. A missing action is not offered: rules come with M4,
 * transfers with M5, debts with M6 and recurring payments with M7.
 */
export type TransactionActions = {
  onMakeRule?: (transaction: Transaction) => void
  onOpenRule?: (rule: number) => void
  /** Takes the choice made by hand back. */
  onRelease?: (transaction: Transaction) => void
  /** Says that it only moved money to another own account, or changes which one. */
  onTransfer?: (transaction: Transaction) => void
  onNotTransfer?: (transaction: Transaction) => void
  /** Says that it pays a debt back, or changes which one. Only for money that went out. */
  onDebt?: (transaction: Transaction) => void
  onNotDebt?: (transaction: Transaction) => void
  /** Says that it comes again and again, or changes which recurring payment it is one of. */
  onSeries?: (transaction: Transaction) => void
  onNotSeries?: (transaction: Transaction) => void
  /** Says whether the state gives tax back for it. Missing: this place does not ask. */
  onTax?: (transaction: Transaction) => void
  /** Changes the amount, the day or the name. Only for what people wrote down themselves. */
  onEdit?: (transaction: Transaction) => void
  onDelete?: (transaction: Transaction) => void
}

type Props = TransactionActions & {
  transaction: Transaction
  name: string
  onOpen: () => void
  /** Opens the list of tags at this button. */
  onTags?: (button: HTMLElement) => void
}

/** The "…" of a row. On phones the same actions are in the sheet of the payment. */
export function TransactionMenu({ transaction, name, onOpen, onTags, ...actions }: Props) {
  const { t } = useTranslation()
  const button = useRef<HTMLButtonElement>(null)
  const tagging = useRef(false)
  const { onMakeRule, onOpenRule, onRelease, onTransfer, onNotTransfer, onDebt, onNotDebt, onSeries, onNotSeries, onTax, onEdit, onDelete } = actions
  const { amount, by, transfer, debt, series, own } = transaction
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button ref={button} variant="ghost" size="icon" aria-label={t('transactions.more', { name })} className="relative">
          <EllipsisIcon aria-hidden className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        collisionPadding={16}
        className="w-72"
        // The list of tags takes the focus once this one is gone. Before, it would lose it again at once.
        onCloseAutoFocus={(e) => {
          if (!tagging.current) return
          tagging.current = false
          e.preventDefault()
          onTags?.(button.current!)
        }}
      >
        {own && onEdit && (
          <DropdownMenuItem onSelect={() => onEdit(transaction)}>
            <PencilIcon />
            {t('cash.change')}
          </DropdownMenuItem>
        )}
        {by?.source === 'rule' ? (
          onOpenRule && (
            <DropdownMenuItem onSelect={() => onOpenRule(by.id)}>
              <ListChecksIcon />
              {t('transactions.openRule')}
            </DropdownMenuItem>
          )
        ) : (
          onMakeRule && (
            <DropdownMenuItem onSelect={() => onMakeRule(transaction)}>
              <SparklesIcon />
              {t('transactions.makeRule')}
            </DropdownMenuItem>
          )
        )}
        {onTransfer && !debt && (
          <DropdownMenuItem onSelect={() => onTransfer(transaction)}>
            <ArrowLeftRightIcon />
            {t(transfer ? 'transfers.change' : 'transfers.title')}
          </DropdownMenuItem>
        )}
        {onNotTransfer && transfer && (
          <DropdownMenuItem onSelect={() => onNotTransfer(transaction)}>
            <UnlinkIcon />
            {t('transfers.remove')}
          </DropdownMenuItem>
        )}
        {onDebt && amount < 0 && !transfer && (
          <DropdownMenuItem onSelect={() => onDebt(transaction)}>
            <HandCoinsIcon />
            {t(debt ? 'debts.changePayment' : 'debts.paymentOf')}
          </DropdownMenuItem>
        )}
        {onNotDebt && debt && (
          <DropdownMenuItem onSelect={() => onNotDebt(transaction)}>
            <UnlinkIcon />
            {t('debts.removePayment')}
          </DropdownMenuItem>
        )}
        {/* Debts are among the recurring payments by themselves. */}
        {onSeries && !debt && (
          <DropdownMenuItem onSelect={() => onSeries(transaction)}>
            <RepeatIcon />
            {t(series ? 'recurring.changeWhich' : 'recurring.one')}
          </DropdownMenuItem>
        )}
        {onNotSeries && series && (
          <DropdownMenuItem onSelect={() => onNotSeries(transaction)}>
            <UnlinkIcon />
            {t('recurring.remove')}
          </DropdownMenuItem>
        )}
        {onRelease && by?.source === 'manual' && !transfer && !debt && (
          <DropdownMenuItem onSelect={() => onRelease(transaction)}>
            <Undo2Icon />
            {t('transactions.release')}
          </DropdownMenuItem>
        )}
        {onTax && !transfer && !debt && (
          <DropdownMenuItem onSelect={() => onTax(transaction)}>
            <ReceiptEuroIcon />
            {t('tax.title')}
          </DropdownMenuItem>
        )}
        {onTags && (
          <DropdownMenuItem onSelect={() => (tagging.current = true)}>
            <TagIcon />
            {t('tags.choose')}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={onOpen}>
          <StickyNoteIcon />
          {t(transaction.note ? 'transactions.editNote' : 'transactions.addNote')}
        </DropdownMenuItem>
        {own && onDelete && (
          <DropdownMenuItem onSelect={() => onDelete(transaction)}>
            <Trash2Icon />
            {t('cash.delete')}
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
