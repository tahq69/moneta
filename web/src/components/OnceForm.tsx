import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FormError } from '@/components/FormError'
import { MoneyField } from '@/components/MoneyField'
import { SelectField } from '@/components/SelectField'
import { type Course, type Once, type Plan, savedBy, timeName } from '@/lib/debts'
import { formatMoney, formatMonth } from '@/lib/format'
import { moveMonth } from '@/lib/transactions'
import { useAnswer } from '@/lib/useAnswer'

type Props = {
  plan: Plan
  /** What the plan does without it. */
  course: Pick<Course, 'free' | 'interest'>
  /** The first month it can be paid in. */
  from: string
  onAsk: (once: Once) => Promise<Pick<Course, 'free' | 'interest'>>
}

/** "What if": one more payment from a bonus or a tax refund. It only shows what would happen. */
export function OnceForm({ plan, course, from, onAsk }: Props) {
  const { t, i18n } = useTranslation()
  const [amount, setAmount] = useState<number | undefined>(0)
  const [month, setMonth] = useState(from)
  const once = amount && amount > 0 ? { amount, month } : undefined
  const { answer, problem, waiting } = useAnswer(once && JSON.stringify([plan, once]), () => onAsk(once!))
  const saved = answer && savedBy(answer, course)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <div className="grid items-start gap-x-4 gap-y-5 sm:grid-cols-2">
        <MoneyField label={t('debts.onceAmount')} value={amount} onValueChange={setAmount} />
        <SelectField
          label={t('debts.onceMonth')}
          options={Array.from({ length: 18 }, (_, i) => moveMonth(from, i)).map((value) => ({
            value,
            label: formatMonth(value, i18n.language),
          }))}
          value={month}
          onValueChange={setMonth}
        />
      </div>
      <FormError message={once && problem} />
      <p aria-live="polite" aria-busy={waiting} className={answer ? 'text-lg text-pretty' : 'text-muted-foreground'}>
        {!once || !answer
          ? t('debts.onceHint')
          : !answer.free
            ? t('debts.onceNever')
            : [
                t('debts.onceFree', { month: formatMonth(answer.free, i18n.language) }),
                saved && saved.months > 0 && t('debts.sooner', { time: timeName(saved.months, t) }),
                saved && saved.interest > 0 && t('debts.lessInterest', { amount: money(saved.interest) }),
              ]
                .filter(Boolean)
                .join(' ')}
      </p>
    </div>
  )
}
