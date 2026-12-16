import { PlusIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { SeriesMark } from '@/components/Mark'
import { PeriodDots } from '@/components/PeriodDots'
import { Button } from '@/components/ui/button'
import type { CategoryView } from '@/lib/categories'
import { formatMoney } from '@/lib/format'
import type { Suggestion } from '@/lib/recurring'

type Props = {
  suggestions: Suggestion[]
  categories: Map<number, CategoryView>
  accountOf: (id: number) => string
  onAdd: (suggestion: Suggestion) => Promise<unknown>
  /** It is not recurring: never asked again. */
  onDismiss: (suggestion: Suggestion) => Promise<unknown>
}

/** Payments that look recurring. One press adds them with what Moneta sees; that can be changed later. */
export function SuggestionList({ suggestions, categories, accountOf, onAdd, onDismiss }: Props) {
  const { t, i18n } = useTranslation()
  const [pending, setPending] = useState<string>()

  async function answer(key: string, act: () => Promise<unknown>) {
    setPending(key)
    await act()
    setPending(undefined)
  }

  return (
    <ul className="flex flex-col gap-7">
      {suggestions.map((suggestion) => {
        const { key, name, kind, every, amount, varies, category, account, payments } = suggestion
        const money = formatMoney(amount, i18n.language)
        return (
          <li key={key} className="flex gap-4">
            <SeriesMark kind={kind} category={category === undefined ? undefined : categories.get(category)} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-4">
                <p className="min-w-0 wrap-anywhere">{name}</p>
                <p className={`shrink-0 tabular-nums ${kind === 'in' ? 'text-positive' : ''}`}>
                  {varies ? t('recurring.about', { amount: money }) : money}
                </p>
              </div>
              <p className="mb-3 text-sm text-muted-foreground">
                {t(`recurring.every.${every}`)} · {accountOf(account)}
              </p>
              <PeriodDots dates={payments.map((p) => p.date)} every={every} />
              <div className="mt-4 flex flex-wrap gap-2">
                <Button type="button" disabled={!!pending} onClick={() => void answer(key, () => onAdd(suggestion))}>
                  <PlusIcon aria-hidden />
                  {t('recurring.add')}
                  <span className="sr-only">: {name}</span>
                </Button>
                <Button type="button" variant="secondary" disabled={!!pending} onClick={() => void answer(key, () => onDismiss(suggestion))}>
                  {t('recurring.dismiss')}
                  <span className="sr-only">: {name}</span>
                </Button>
              </div>
            </div>
          </li>
        )
      })}
    </ul>
  )
}
