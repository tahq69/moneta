import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { AccountSheet } from '@/components/AccountSheet'
import { CashCountSheet } from '@/components/CashCountSheet'
import { CashPaymentSheet } from '@/components/CashPaymentSheet'
import { type Account, accountName, type Person } from '@/lib/accounts'
import { type CashTools, walletsOf } from '@/lib/cash'
import { formatMoney } from '@/lib/format'
import { paymentName, type Transaction } from '@/lib/transactions'

type State = { sheet: 'account' | 'payment' | 'count'; open: boolean; wallet?: number; payment?: Transaction; time: number }

/** The sheets about cash, and what is said after them. `pay()` without any cash account makes one first. */
export function useCash(tools: CashTools, accounts: Account[], people: Person[]) {
  const { onSaveCash, onDeleteCash, onCountCash, onSaveAccount, ...lists } = tools
  const { t, i18n } = useTranslation()
  // What is open stays while it slides out, and every opening starts afresh.
  const [state, setState] = useState<State>({ sheet: 'payment', open: false, time: 0 })
  const show = (next: Pick<State, 'sheet' | 'wallet' | 'payment'>) =>
    setState(({ time }) => ({ ...next, open: true, time: time + 1 }))
  const of = (sheet: State['sheet']) => ({
    key: `${sheet}-${state.sheet === sheet ? state.time : 0}`,
    open: state.open && state.sheet === sheet,
    onClose: () => setState((s) => (s.sheet === sheet ? { ...s, open: false } : s)),
  })
  const close = () => setState((s) => ({ ...s, open: false }))
  const money = (cents: number) => formatMoney(cents, i18n.language)

  /** One message at a time, also with those of the page of transactions. */
  function tell(text: string, undo: () => Promise<unknown>) {
    const back = () => void undo().catch((problem: Error) => toast.error(problem.message))
    toast.success(text, { id: 'category', action: { label: t('common.undo'), onClick: back } })
  }
  const { key: accountKey, ...account } = of('account')
  const { key: paymentKey, ...payment } = of('payment')
  const { key: countKey, ...count } = of('count')

  return {
    /** Writes down a payment. */
    pay: (wallet?: number) => show({ sheet: walletsOf(accounts, people).length ? 'payment' : 'account', wallet }),
    change: (transaction: Transaction) => show({ sheet: 'payment', payment: transaction }),
    /** Undefined while counting is not there yet. */
    count: onCountCash && ((wallet?: number) => show({ sheet: 'count', wallet })),
    remove: async (transaction: Transaction) => {
      try {
        const { undo } = await onDeleteCash(transaction)
        tell(t('cash.deleted', { name: paymentName(transaction, t) }), undo)
      } catch (problem) {
        toast.error((problem as Error).message)
      }
    },
    sheets: (
      <>
        <AccountSheet
          key={accountKey}
          {...account}
          type="cash"
          today={lists.today}
          people={people}
          accounts={accounts}
          onSave={async (fields) => {
            const { id } = await onSaveAccount(fields)
            // Another kind of account may have been made after all.
            if (fields.type === 'cash') show({ sheet: 'payment', wallet: id })
            else close()
          }}
        />
        <CashPaymentSheet
          key={paymentKey}
          {...payment}
          {...lists}
          accounts={accounts}
          people={people}
          wallet={state.wallet}
          payment={state.payment}
          onSave={async (fields, another) => {
            const { undo } = await onSaveCash(fields, state.payment)
            if (another) return // the sheet says it itself
            close()
            const name = fields.who || t(fields.amount > 0 ? 'cash.received' : 'cash.nameless')
            tell(t('cash.saved', { name, amount: money(Math.abs(fields.amount)) }), undo)
          }}
          onCount={onCountCash && ((wallet) => show({ sheet: 'count', wallet }))}
        />
        {onCountCash && (
        <CashCountSheet
          key={countKey}
          {...count}
          {...lists}
          accounts={accounts}
          people={people}
          wallet={state.wallet}
          onSave={async (counted) => {
            const { undo } = await onCountCash(counted)
            close()
            const wallet = accounts.find((a) => a.id === counted.account)!
            tell(t('cash.counted', { name: accountName(wallet, people, t), amount: money(counted.amount) }), undo)
          }}
        />
        )}
      </>
    ),
  }
}
