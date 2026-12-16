import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { AccountField } from '@/components/AccountField'
import { FormError } from '@/components/FormError'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { RadioList } from '@/components/RadioList'
import { Skeleton } from '@/components/ui/skeleton'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { formatDate, formatMoney } from '@/lib/format'
import { transferKind } from '@/lib/savings'
import type { Transaction, TransferTarget } from '@/lib/transactions'

type Props = {
  transaction: Transaction
  accounts: Account[]
  people: Person[]
  /** Payments in other accounts that can be the other side, the nearest day first. */
  onFind: (transaction: Transaction) => Promise<Transaction[]>
  /** `other`: the payment on the other side, when one was chosen. */
  onSave: (to: TransferTarget, other?: number) => Promise<unknown>
}

/** Says that a payment only moved money between own accounts, and to which one. Only about this payment. */
export function TransferSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('transfers.title')}>
      <TransferForm {...form} />
    </FormSheet>
  )
}

function TransferForm({ transaction, accounts, people, onFind, onSave }: Props) {
  const { t, i18n } = useTranslation()
  const { amount, transfer, who, description, account } = transaction
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const out = amount < 0

  const [found, setFound] = useState<Transaction[]>()
  const [problem, setProblem] = useState<string>()
  const [side, setSide] = useState<number | 'another'>()
  const [target, setTarget] = useState(transfer?.with)
  const [tried, setTried] = useState(false)
  const find = useRef(() => onFind(transaction))

  useEffect(() => {
    let here = true
    find.current().then(
      (sides) => {
        if (!here) return
        setFound(sides)
        // What it is now, or the only one there is. Of several, people choose.
        const now = sides.find((s) => s.id === transfer?.other)
        const only = !transfer && sides.length === 1 ? sides[0] : undefined
        setSide((now ?? only)?.id ?? (transfer || !sides.length ? 'another' : undefined))
      },
      (failed: Error) => here && setProblem(failed.message),
    )
    return () => void (here = false)
  }, [transfer])

  const accountOf = (id: number) => accounts.find((a) => a.id === id)
  const nameOf = (id: number) => {
    const found = accountOf(id)
    return found ? accountName(found, people, t) : ''
  }
  const chosen = side === 'another' ? target : found?.find((s) => s.id === side)?.account

  const there = typeof chosen === 'number' ? accountOf(chosen) : undefined
  const here = accountOf(account)
  const kind = out ? transferKind(here, there) : transferKind(there, here)
  const effect = [
    side === 'another' && there && t(there.noStatements ? 'transfers.adds' : 'transfers.joins'),
    chosen !== undefined && kind !== 'plain' && t(`transfers.counts.${kind}`),
  ].filter(Boolean)

  async function save() {
    setTried(true)
    if (chosen !== undefined) await onSave(chosen, typeof side === 'number' ? side : undefined)
  }

  const missing = tried && chosen === undefined ? t('transfers.need') : undefined
  return (
    <SheetForm onSubmit={save} submit={t('common.save')}>
      <div>
        <p className="text-lg wrap-break-word">{who || description || t('transactions.noName')}</p>
        <p className="text-4xl font-light tracking-tight tabular-nums">{money(Math.abs(amount))}</p>
        <p className="mt-2 text-sm text-muted-foreground">
          {nameOf(account)} · {formatDate(transaction.date, i18n.language)}
        </p>
      </div>
      <p className="text-pretty text-muted-foreground">{t('transfers.hint')}</p>
      {problem ? (
        <FormError message={problem} />
      ) : !found ? (
        <div role="status" aria-label={t('transfers.looking')} className="flex flex-col gap-4">
          <Skeleton className="h-5 w-40" />
          <Skeleton className="h-11 w-full" />
        </div>
      ) : (
        <>
          {found.length > 0 && (
            <RadioList
              label={t(out ? 'transfers.cameIn' : 'transfers.left')}
              error={side === undefined ? missing : undefined}
              options={[
                ...found.map((x) => ({
                  value: x.id as number | 'another',
                  title: nameOf(x.account),
                  detail: [formatDate(x.date, i18n.language), x.who, x.description].filter(Boolean).join(' · '),
                })),
                { value: 'another', title: t('transfers.another') },
              ]}
              value={side}
              onValueChange={setSide}
            />
          )}
          {side === 'another' && (
            <AccountField
              label={t(out ? 'transfers.accountTo' : 'transfers.accountFrom')}
              error={missing}
              accounts={accounts.filter((a) => a.id !== account)}
              people={people}
              outside
              value={target}
              onValueChange={setTarget}
            />
          )}
        </>
      )}
      <p aria-live="polite" className="text-sm text-pretty text-muted-foreground empty:hidden">
        {effect.join(' ')}
      </p>
    </SheetForm>
  )
}
