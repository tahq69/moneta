import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { formatMoney, localeFor } from '@/lib/format'
import { SECTIONS } from '@/lib/nav'

import { categoriesOf, TRANSACTIONS } from './data'

/** Money in the language of the toolbar. */
export function useMoney() {
  const { i18n } = useTranslation()
  return (cents: number) => formatMoney(cents, i18n.language)
}

/** "August 2027" for a number of months after March 2026. */
export function useMonthName() {
  const { i18n } = useTranslation()
  return (months: number) =>
    new Intl.DateTimeFormat(localeFor(i18n.language), { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
      new Date(Date.UTC(2026, 2 + months, 1)),
    )
}

/** The app's sections as links that go nowhere. */
export function useSections(current = '/') {
  const { t } = useTranslation()
  return SECTIONS.map(({ to, title, icon }) => ({
    Icon: icon,
    label: t(title),
    link: {
      href: to,
      'aria-current': to === current ? ('page' as const) : undefined,
      onClick: (event: React.MouseEvent) => event.preventDefault(),
    },
  }))
}

/** The sample month; giving a payment a category changes every total on the page. */
export function useMonth() {
  const [rows, setRows] = useState(() => TRANSACTIONS.toReversed())
  return {
    rows,
    open: rows.filter((r) => !r.category),
    categories: categoriesOf(rows),
    choose: (id: number, category: string) => setRows((old) => old.map((r) => (r.id === id ? { ...r, category } : r))),
  }
}
