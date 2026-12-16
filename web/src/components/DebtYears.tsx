import { useTranslation } from 'react-i18next'

import type { DebtYear } from '@/lib/debts'
import { formatMoney } from '@/lib/format'

type Props = {
  years: DebtYear[]
  /** The name of what the plan is compared with. */
  other?: string
}

/** How debts go down, year by year: the same as the BalanceChart, to read. */
export function DebtYears({ years, other }: Props) {
  const { t, i18n } = useTranslation()
  // Whole euros: five columns have to fit on a phone, and nobody plans cents for years.
  const money = (cents: number) => formatMoney(Math.round(cents / 100) * 100, i18n.language).replace(/[.,]00(?=\D*$)/, '')
  const cell = 'py-1.5 pl-2 text-right tabular-nums'
  const head = 'py-2 pl-2 text-right font-normal'
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b align-bottom text-muted-foreground">
          <th className="py-2 text-left font-normal">{t('debts.year')}</th>
          <th className={head}>{t('debts.paid')}</th>
          <th className={head}>{t('debts.ofInterest')}</th>
          <th className={head}>{t('debts.leftAtEnd')}</th>
          {other && <th className={head}>{other}</th>}
        </tr>
      </thead>
      <tbody>
        {years.map((row) => (
          <tr key={row.year}>
            <th className="py-1.5 text-left font-normal tabular-nums">{row.year}</th>
            <td className={cell}>{row.paid ? money(row.paid) : '–'}</td>
            <td className={cell}>{row.interest ? money(row.interest) : '–'}</td>
            <td className={cell}>{money(row.left)}</td>
            {other && <td className={cell}>{money(row.other ?? 0)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  )
}
