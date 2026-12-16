import { ClockAlertIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ListRow } from '@/components/ListRow'
import { DebtMark, SeriesMark } from '@/components/Mark'
import type { CategoryView } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { daysBetween, type ForecastEvent } from '@/lib/forecast'
import { formatInDays, formatMoney, formatShortDay } from '@/lib/format'

const SOON = 14 // days: "in 43 days" says less than the date

type Props = {
  event: ForecastEvent
  today: string
  categories: Map<number, CategoryView>
  debts: Debt[]
  /** The name of its account, where there are several. */
  account?: string
  /** What is there after it. */
  left?: number
  onOpen: () => void
}

/** Something that will come or go: when, how much, and what is left then. */
export function ForecastRow({ event, today, categories, debts, account, left, onOpen }: Props) {
  const { t, i18n } = useTranslation()
  const { name, kind, category, debt, date, late, amount, about, payday } = event
  const days = daysBetween(today, date)
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const signed = `${kind === 'in' ? '+' : ''}${money(amount)}`
  const when = [formatShortDay(date, i18n.language), days <= SOON && formatInDays(days, i18n.language)].filter(Boolean).join(', ')
  return (
    <ListRow
      mark={
        debt ? (
          <DebtMark debt={debts.find((d) => d.id === debt)} />
        ) : (
          <SeriesMark kind={kind} category={category === undefined ? undefined : categories.get(category)} />
        )
      }
      title={name}
      detail={
        <>
          {late ? (
            <span className="flex items-start gap-1.5 text-foreground">
              <ClockAlertIcon aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
              {t('recurring.states.late', { date: formatShortDay(late, i18n.language) })}
            </span>
          ) : (
            <span className="block">{[when, payday && t('recurring.payday')].filter(Boolean).join(' · ')}</span>
          )}
          {account && <span className="block">{account}</span>}
        </>
      }
      end={
        <span className="block text-right">
          <span className={kind === 'in' ? 'text-positive' : undefined}>
            {about ? t('recurring.about', { amount: signed }) : signed}
          </span>
          {left !== undefined && (
            <span className={`block text-sm ${left < 0 ? 'text-negative' : 'text-muted-foreground'}`}>
              {t('forecast.left', { amount: money(left) })}
            </span>
          )}
        </span>
      }
      onClick={onOpen}
    />
  )
}
