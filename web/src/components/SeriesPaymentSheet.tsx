import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { PeriodDots } from '@/components/PeriodDots'
import { SeriesField } from '@/components/SeriesField'
import { SeriesInputs } from '@/components/SeriesInputs'
import { SwitchField } from '@/components/SwitchField'
import { Skeleton } from '@/components/ui/skeleton'
import { formatDate, formatMoney } from '@/lib/format'
import {
  readDraft,
  type Series,
  type SeriesDraft,
  type SeriesFields,
  type SeriesGuess,
  type SeriesKind,
  stepDate,
} from '@/lib/recurring'
import type { Transaction } from '@/lib/transactions'

type Props = {
  transaction: Transaction
  /** The name of its account. */
  account: string
  /** Those that are known already. */
  series: Series[]
  /** Looks for others like it. */
  onGuess: () => Promise<SeriesGuess>
  /** `alike`: others with the same words join too, now and later. */
  onSave: (to: number | SeriesFields, alike: boolean) => Promise<unknown>
}

/** Says that a payment comes again and again: which one it is, or a new one that starts with what Moneta sees. */
export function SeriesPaymentSheet({ open, onClose, ...form }: Props & { open: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  return (
    <FormSheet open={open} onClose={onClose} title={t('recurring.one')}>
      <Guessed {...form} />
    </FormSheet>
  )
}

function Guessed({ onGuess, ...form }: Props) {
  const { t } = useTranslation()
  const [guess, setGuess] = useState<SeriesGuess>()
  const [error, setError] = useState<string>()
  const ask = useRef(onGuess)
  useEffect(() => {
    let here = true
    ask.current().then(
      (found) => here && setGuess(found),
      (problem: Error) => here && setError(problem.message),
    )
    return () => void (here = false)
  }, [])

  if (guess) return <SeriesPaymentForm guess={guess} {...form} />
  return (
    <div className="flex flex-col gap-6 px-5 pt-1 pb-8 md:px-7">
      <Head {...form} />
      {error ? (
        <FormError message={error} />
      ) : (
        <div role="status" aria-label={t('rules.checking')} className="flex flex-col gap-4">
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-2/3" />
        </div>
      )}
    </div>
  )
}

const kindOf = ({ amount, transfer }: Transaction): SeriesKind => (transfer ? 'move' : amount > 0 ? 'in' : 'out')

function SeriesPaymentForm({ transaction, account, series, guess, onSave }: Omit<Props, 'onGuess'> & { guess: SeriesGuess }) {
  const { t } = useTranslation()
  const { who, description, amount, date } = transaction
  const { pattern, payments, looksFor } = guess
  const kind = kindOf(transaction)
  const [to, setTo] = useState<number | 'new'>(transaction.series ?? 'new')
  const [draft, setDraft] = useState<SeriesDraft>({
    name: who || description || '',
    kind,
    every: 'month',
    next: stepDate(date, 'month'),
    amount: Math.abs(amount),
    varies: false,
    account: transaction.account,
    ...pattern,
  })
  // One that belongs to something already was found, and does not need to look for more.
  const [alike, setAlike] = useState(transaction.series === undefined)
  const [tried, setTried] = useState(false)
  const others = payments.length - 1

  async function save() {
    setTried(true)
    const fields = to === 'new' ? readDraft(draft) : to
    if (fields !== undefined) await onSave(fields, alike)
  }

  return (
    <SheetForm onSubmit={save} submit={t('common.save')}>
      <Head transaction={transaction} account={account} />
      <SeriesField
        label={t('recurring.which')}
        series={series.filter((s) => s.kind === kind || s.id === transaction.series)}
        value={to}
        onValueChange={setTo}
      />
      {to === 'new' && (
        <>
          <div className="flex flex-col gap-3">
            <p className="text-pretty">
              {t(others > 0 ? (pattern ? 'recurring.foundAlike' : 'recurring.foundUnsure') : 'recurring.foundNone', { count: others })}
            </p>
            {pattern && <PeriodDots dates={payments.map((p) => p.date)} every={pattern.every} />}
          </div>
          <SeriesInputs draft={draft} onChange={setDraft} tried={tried} />
        </>
      )}
      {looksFor && (
        <SwitchField
          label={t('recurring.alike')}
          hint={t('recurring.alikeHint', { words: looksFor })}
          checked={alike}
          onCheckedChange={setAlike}
        />
      )}
    </SheetForm>
  )
}

function Head({ transaction, account }: Pick<Props, 'transaction' | 'account'>) {
  const { t, i18n } = useTranslation()
  const { who, description, date, amount } = transaction
  return (
    <div>
      <p className="text-lg wrap-break-word">{who || description || t('transactions.noName')}</p>
      <p className={`text-4xl font-light tracking-tight tabular-nums ${amount > 0 ? 'text-positive' : ''}`}>
        {amount > 0 && '+'}
        {formatMoney(amount, i18n.language)}
      </p>
      <p className="mt-2 text-sm text-muted-foreground">
        {[account, formatDate(date, i18n.language), who && description].filter(Boolean).join(' · ')}
      </p>
    </div>
  )
}
