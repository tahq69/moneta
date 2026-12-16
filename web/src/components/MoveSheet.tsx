import { ListIcon, UnlinkIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { SwitchField } from '@/components/SwitchField'
import { Button } from '@/components/ui/button'
import { formatDate, formatMoney } from '@/lib/format'
import type { Move, Side } from '@/lib/savings'
import type { TransferTarget } from '@/lib/transactions'

type Props = {
  move: Move
  /** What it is for the savings of the whole household. */
  side: Side
  accountOf: (account: TransferTarget) => string
  onCount: (counted: boolean) => void
  /** It went through another account, but was not one move. */
  onSplit: () => void
  onOpenPayment: () => void
}

/** One transfer of savings, and whether it counts. What it is changes with the payment, not here. */
export function MoveSheet({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { move, side, accountOf, onCount, onSplit, onOpenPayment } = props
  const { t, i18n } = useTranslation()
  const facts = [
    [t('savings.date'), formatDate(move.date, i18n.language)],
    [t('transfers.from'), accountOf(move.from)],
    [t('savings.throughLabel'), move.through && accountOf(move.through)],
    [t('transfers.to'), accountOf(move.to)],
  ].filter((fact) => fact[1])

  return (
    <FormSheet open={open} onClose={onClose} title={t('savings.move')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-6 md:px-7">
        <div>
          <p className="text-lg">{t(`savings.${side}`)}</p>
          <p className="text-4xl font-light tracking-tight tabular-nums">{formatMoney(move.amount, i18n.language)}</p>
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
          {facts.map(([name, value]) => (
            <div key={name} className="contents">
              <dt className="text-muted-foreground">{name}</dt>
              <dd className="text-right wrap-anywhere">{value}</dd>
            </div>
          ))}
        </dl>
        {side === 'in' || side === 'out' ? (
          <SwitchField
            label={t('savings.count')}
            hint={t('savings.countHint')}
            checked={move.counted}
            onCheckedChange={onCount}
          />
        ) : (
          <p className="text-pretty text-muted-foreground">{t('savings.betweenHint')}</p>
        )}
        <div className="-ml-4 flex flex-col items-start">
          <Button type="button" variant="ghost" onClick={onOpenPayment}>
            <ListIcon aria-hidden />
            {t('savings.openPayment')}
          </Button>
          {move.through && (
            <Button type="button" variant="ghost" onClick={onSplit}>
              <UnlinkIcon aria-hidden />
              {t('savings.split')}
            </Button>
          )}
        </div>
      </div>
    </FormSheet>
  )
}
