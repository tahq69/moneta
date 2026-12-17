import { ChevronDownIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { ListRow } from '@/components/ListRow'
import { LongList } from '@/components/LongList'
import { ResultMark } from '@/components/Mark'
import { Message } from '@/components/Message'
import { Skeleton } from '@/components/ui/skeleton'
import type { CategoryView } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDate, formatMoney } from '@/lib/format'
import type { RuleChanges } from '@/lib/rules'
import type { Tag } from '@/lib/tags'
import type { Transaction } from '@/lib/transactions'

type Props = {
  categories: Map<number, CategoryView>
  accountOf: (id: number) => string
  debts: Debt[]
  tags?: Tag[]
  /** What would change; nothing is saved. */
  onCheck: () => Promise<RuleChanges[]>
  onApply: () => Promise<unknown>
}

/** Runs all rules again over every payment, after showing what that changes. */
export function ApplyRulesSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('rules.applyAll')}>
      <Changes {...form} />
    </FormSheet>
  )
}

function Changes({ onCheck, onApply, tags, ...names }: Props) {
  const { t } = useTranslation()
  const [changes, setChanges] = useState<RuleChanges[]>()
  const [error, setError] = useState<string>()
  const check = useRef(onCheck)

  useEffect(() => {
    let here = true
    check.current().then(
      (found) => here && setChanges(found),
      (problem: Error) => here && setError(problem.message),
    )
    return () => void (here = false)
  }, [])

  if (error || !changes || changes.length === 0) {
    return (
      <div className="px-5 pt-1 pb-8 md:px-7">
        {error ? (
          <FormError message={error} />
        ) : changes ? (
          <Message tone="positive" title={t('rules.inOrder')}>
            {t('rules.inOrderHint')}
          </Message>
        ) : (
          <div role="status" aria-label={t('rules.checking')} className="flex flex-col gap-4">
            {['w-48', 'w-36', 'w-40'].map((width) => (
              <div key={width} className="flex items-center gap-4">
                <Skeleton className="size-10 rounded-full" />
                <Skeleton className={`h-5 ${width}`} />
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }
  return (
    <SheetForm
      submit={t('rules.changeCount', { count: changes.reduce((sum, c) => sum + c.payments.length, 0) })}
      onSubmit={onApply}
    >
      <p className="text-muted-foreground">{t('rules.applyHint')}</p>
      <ul>
        {changes.map((change) => (
          <RuleLine key={change.id} {...change} {...names} allTags={tags} />
        ))}
      </ul>
    </SheetForm>
  )
}

function RuleLine(props: RuleChanges & Pick<Props, 'categories' | 'accountOf' | 'debts'> & { allTags?: Tag[] }) {
  const { name, category, payments, categories, accountOf, debts, allTags } = props
  const { t, i18n } = useTranslation()
  const [open, setOpen] = useState(false)
  const now = ({ category: own, transfer: moved, debt: paid }: Transaction) => {
    if (paid) return t('rules.wasDebt', { debt: debts.find((d) => d.id === paid.id)?.name })
    if (!moved) return own !== undefined && t('rules.was', { category: categories.get(own)?.path })
    return t('rules.wasTransfer', { account: moved.with === 'outside' ? t('transfers.outside') : accountOf(moved.with) })
  }
  return (
    <li>
      <ListRow
        mark={
          <ResultMark
            result={props}
            category={category === undefined ? undefined : categories.get(category)}
            debts={debts}
            tags={allTags}
          />
        }
        title={name}
        detail={t('transactions.found', { count: payments.length })}
        end={<ChevronDownIcon aria-hidden className={`size-5 transition-transform ${open ? 'rotate-180' : ''}`} />}
        expanded={open}
        onClick={() => setOpen(!open)}
      />
      {open && (
        <div className="pb-4 pl-14">
          <LongList items={payments}>
            {(payment) => (
              <li key={payment.id} className="flex justify-between gap-4 py-1.5 text-sm">
                <span className="min-w-0">
                  <span className="block wrap-anywhere">
                    {payment.who || payment.description || t('transactions.noName')}
                  </span>
                  <span className="block text-muted-foreground">
                    {[formatDate(payment.date, i18n.language), now(payment)].filter(Boolean).join(' · ')}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums">{formatMoney(payment.amount, i18n.language)}</span>
              </li>
            )}
          </LongList>
        </div>
      )}
    </li>
  )
}
