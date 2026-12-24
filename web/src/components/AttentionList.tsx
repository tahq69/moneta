import {
  BanknoteIcon,
  CalendarX2Icon,
  ChevronDownIcon,
  ChevronRightIcon,
  CircleCheckIcon,
  ClockAlertIcon,
  FileQuestionMarkIcon,
  HistoryIcon,
  LandmarkIcon,
  type LucideIcon,
  PiggyBankIcon,
  ScaleIcon,
  ShieldAlertIcon,
  SparklesIcon,
  TagIcon,
  TrendingDownIcon,
  WandSparklesIcon,
} from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ListRow } from '@/components/ListRow'
import { CategoryMark, Mark, TransferMark } from '@/components/Mark'
import { Button } from '@/components/ui/button'
import type { Attention } from '@/lib/dashboard'
import { formatDate, formatMoney, formatShortDay } from '@/lib/format'

const ROOM = 4 // on the screen at once; a longer list looks like work

const ICONS: Record<Exclude<Attention['kind'], 'unsorted' | 'transfers'>, LucideIcon> = {
  below: TrendingDownIcon,
  late: ClockAlertIcon,
  balance: ScaleIcon,
  backup: ShieldAlertIcon,
  bank_ends: LandmarkIcon,
  bank_failed: LandmarkIcon,
  old: HistoryIcon,
  cash: BanknoteIcon,
  loan: FileQuestionMarkIcon,
  price: TagIcon,
  stopped: CalendarX2Icon,
  savings: PiggyBankIcon,
  recurring: SparklesIcon,
  rules: WandSparklesIcon,
}
/** Money that is missing, or may be lost. The others can wait. */
const URGENT = new Set<Attention['kind']>(['below', 'late', 'balance', 'backup'])

type Props = {
  /** The most important first. */
  items: Attention[]
  today: string
  accountOf: (id: number) => string
  onOpen: (item: Attention) => void
}

/** What needs people, one line each. A press goes to the place where they can do something about it. */
export function AttentionList({ items, today, accountOf, onOpen }: Props) {
  const { t, i18n } = useTranslation()
  const [unfolded, setUnfolded] = useState(false)
  const more = items.length - ROOM
  // One alone needs no button.
  const shown = unfolded || more <= 1 ? items : items.slice(0, ROOM)
  const soon = (date: string) => formatShortDay(date, i18n.language)
  const money = (cents: number) => formatMoney(Math.abs(cents), i18n.language)

  function wordsOf(item: Attention): [title: string, detail: string] {
    switch (item.kind) {
      case 'below': {
        const { account, from, low } = item
        const name = accountOf(account)
        return [
          from === today ? t('attention.belowNow', { account: name }) : t('attention.below', { account: name, date: soon(from) }),
          t('attention.belowHint', { amount: money(low.amount), date: soon(low.date) }),
        ]
      }
      case 'late':
        return [t('attention.late', { name: item.name }), t('attention.lateHint', { date: soon(item.date) })]
      case 'balance':
        return [
          t('attention.balance', { account: accountOf(item.account) }),
          t('attention.balanceHint', { amount: money(item.difference) }),
        ]
      case 'bank_ends':
        return [
          item.date > today
            ? t('attention.bankEnds', { bank: item.name, date: formatDate(item.date, i18n.language) })
            : t('attention.bankEnded', { bank: item.name }),
          t('attention.bankEndsHint'),
        ]
      case 'bank_failed':
        return [t('attention.bankFailed', { bank: item.name }), t('attention.bankFailedHint')]
      case 'backup':
        return [t(`backups.problems.${item.problem}`), t(`attention.backup`)]
      case 'old':
        return [t('attention.old', { date: formatDate(item.since, i18n.language) }), t('attention.oldHint')]
      case 'unsorted':
        return [t('transactions.unsorted', { count: item.count }), t('attention.unsortedHint')]
      case 'transfers':
        return [t('transfers.checks', { count: item.count }), t('transfers.checksHint')]
      case 'cash':
        return [t('cash.withdrawals', { count: item.count }), t('cash.withdrawalsHint')]
      case 'loan':
        return [t('debts.unknown', { reference: item.reference }), item.lender]
      case 'recurring':
        return [t('recurring.suggested', { count: item.count }), t('recurring.suggestedHint')]
      default:
        return [t(`attention.${item.kind}`, { count: item.count }), t(`attention.${item.kind}Hint`)]
    }
  }

  if (items.length === 0) {
    return (
      <ListRow
        mark={
          <Mark>
            <CircleCheckIcon strokeWidth={1.5} className="text-positive" />
          </Mark>
        }
        title={t('attention.nothing')}
        detail={t('attention.nothingHint')}
      />
    )
  }
  return (
    <>
      <ul>
        {shown.map((item) => {
          const [title, detail] = wordsOf(item)
          return (
            <li key={title}>
              <ListRow
                mark={<AttentionMark kind={item.kind} />}
                title={title}
                detail={detail}
                end={<ChevronRightIcon aria-hidden className="size-5" />}
                onClick={() => onOpen(item)}
              />
            </li>
          )
        })}
      </ul>
      {more > 1 && (
        <Button type="button" variant="ghost" className="mt-1 -ml-4" aria-expanded={unfolded} onClick={() => setUnfolded(!unfolded)}>
          {unfolded ? t('summary.fold') : t('common.showMore', { count: more })}
          <ChevronDownIcon aria-hidden className={`transition-transform ${unfolded ? 'rotate-180' : ''}`} />
        </Button>
      )}
    </>
  )
}

function AttentionMark({ kind }: { kind: Attention['kind'] }) {
  if (kind === 'unsorted') return <CategoryMark />
  if (kind === 'transfers') return <TransferMark />
  const Icon = ICONS[kind]
  return (
    <Mark color={URGENT.has(kind) ? 'var(--warning)' : undefined}>
      <Icon strokeWidth={1.5} />
    </Mark>
  )
}
