import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import type { Progress } from '@/lib/debts'
import { formatDate, formatMoney, formatMonth } from '@/lib/format'

type Props = { open: boolean; onClose: () => void; progress: Progress }

/** Month by month, what the plan wanted to be left and what was. As a chart both lines would lie on each other. */
export function ProgressSheet({ open, onClose, progress }: Props) {
  const { t, i18n } = useTranslation()
  const money = (cents: number) => formatMoney(cents, i18n.language)
  return (
    <FormSheet open={open} onClose={onClose} title={t('debts.byMonth')}>
      <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        <p className="text-pretty text-muted-foreground">
          {t('debts.byMonthHint', { date: formatDate(progress.since, i18n.language) })}
        </p>
        <table className="mt-6 w-full text-sm">
          <thead>
            <tr className="border-b align-bottom text-muted-foreground">
              <th className="py-2 text-left font-normal">{t('savings.month')}</th>
              <th className="py-2 pl-2 text-right font-normal">{t('debts.planned')}</th>
              <th className="py-2 pl-2 text-right font-normal">{t('debts.really')}</th>
            </tr>
          </thead>
          <tbody>
            {progress.months.toReversed().map(({ month, planned, actual }) => {
              const ahead = planned - actual
              return (
                <tr key={month} className="align-top">
                  <th className="py-2 pr-2 text-left font-normal">{formatMonth(month, i18n.language)}</th>
                  <td className="py-2 pl-2 text-right tabular-nums">{money(planned)}</td>
                  <td className="py-2 pl-2 text-right tabular-nums">
                    {money(actual)}
                    {ahead !== 0 && (
                      <span className="block text-muted-foreground">
                        {t(ahead > 0 ? 'debts.less' : 'debts.more', { amount: money(Math.abs(ahead)) })}
                      </span>
                    )}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </FormSheet>
  )
}
