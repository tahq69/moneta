import { CopyCheckIcon, type LucideIcon, MinusIcon, TriangleAlertIcon } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ListRow } from '@/components/ListRow'
import { LongList } from '@/components/LongList'
import { Mark } from '@/components/Mark'
import { TogglePill } from '@/components/TogglePill'
import { formatDate, formatMoney } from '@/lib/format'
import { countOf, type StatementLine } from '@/lib/imports'

type Status = StatementLine['status']

// The list opens with the first group that has lines.
const GROUPS: Status[] = ['new', 'problem', 'known', 'skipped']
const ICONS: Record<Exclude<Status, 'new'>, LucideIcon> = {
  problem: TriangleAlertIcon,
  known: CopyCheckIcon,
  skipped: MinusIcon,
}

/** The payments of a statement before they are imported: what is new, what is not, and why. */
export function StatementLines({ lines, step }: { lines: StatementLine[]; step?: number }) {
  const { t } = useTranslation()
  const groups = GROUPS.filter((status) => countOf(lines, status) > 0)
  const [chosen, setChosen] = useState<Status>()
  const shown = chosen && groups.includes(chosen) ? chosen : groups[0]

  if (!shown) return <p className="text-muted-foreground">{t('imports.noLines')}</p>
  return (
    <div className="flex flex-col gap-4">
      <div role="group" aria-label={t('imports.lines')} className="flex flex-wrap gap-2">
        {groups.map((status) => (
          <TogglePill key={status} pressed={status === shown} onClick={() => setChosen(status)}>
            {t(`imports.status.${status}`)} <span className="tabular-nums">{countOf(lines, status)}</span>
          </TogglePill>
        ))}
      </div>
      {shown !== 'new' && <p className="text-muted-foreground">{t(`imports.statusHint.${shown}`)}</p>}
      <LongList key={shown} step={step} items={lines.filter((l) => l.status === shown)}>
        {(line) => <Line key={line.line} {...line} />}
      </LongList>
    </div>
  )
}

function Line({ line, status, date, who, description, amount, fee, problem }: StatementLine) {
  const { t, i18n } = useTranslation()
  const Icon = status !== 'new' && ICONS[status]
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const details = [
    date ? formatDate(date, i18n.language) : t('imports.line', { line }),
    who && description,
    fee && t('imports.fee', { amount: money(fee) }),
  ]
  return (
    <li>
      <ListRow
        mark={
          Icon && (
            <Mark>
              <Icon strokeWidth={1.5} className={status === 'problem' ? 'text-warning' : undefined} />
            </Mark>
          )
        }
        title={who || description || t('imports.noName')}
        detail={
          <>
            {details.filter(Boolean).join(' · ')}
            {problem && <span className="block text-foreground">{problem}</span>}
          </>
        }
        end={
          amount !== undefined && (
            <span className={amount > 0 ? 'text-positive' : undefined}>
              {amount > 0 && '+'}
              {money(amount)}
            </span>
          )
        }
      />
    </li>
  )
}
