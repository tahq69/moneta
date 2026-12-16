import { ArrowUpToLineIcon, ListIcon, PencilIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet } from '@/components/FormSheet'
import { CategoryMark, TransferMark } from '@/components/Mark'
import { SwitchField } from '@/components/SwitchField'
import { Button } from '@/components/ui/button'
import type { CategoryView } from '@/lib/categories'
import { formatDate } from '@/lib/format'
import { describeCondition, resultName, type Rule, ruleName, type Wording } from '@/lib/rules'

type Props = {
  rule: Rule
  category?: CategoryView
  accountOf: Wording['accountOf']
  /** It is the first one already. */
  first: boolean
  onToggle: (on: boolean) => void
  onChange: () => void
  onFirst: () => void
  onOpenPayments: () => void
  /** `clear`: the payments it sorted lose their category, and other rules may sort them. */
  onDelete: (clear: boolean) => void
}

/** One rule in words, and everything that can be done with it. */
export function RuleSheet({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { rule, category, accountOf, first, onToggle, onChange, onFirst, onOpenPayments, onDelete } = props
  const { t, i18n } = useTranslation()
  const wording = { t, language: i18n.language, accountOf }
  const given = resultName(rule, () => category?.name, wording)
  const name = ruleName(rule, given, wording)
  const used = rule.payments > 0
  const moves = rule.transfer !== undefined

  return (
    <FormSheet open={open} onClose={onClose} title={t('rules.one')}>
      <div className="flex min-h-0 flex-1 flex-col gap-8 overflow-y-auto px-5 pt-1 pb-6 md:px-7">
        <div>
          {rule.name && <p className="mb-4 text-lg wrap-break-word">{rule.name}</p>}
          <p className="text-sm text-muted-foreground">{t('rules.if')}</p>
          <ul className="mt-1 flex flex-col gap-1">
            {rule.conditions.map((condition, i) => (
              <li key={i} className="wrap-break-word">
                {describeCondition(condition, wording, 99)}
              </li>
            ))}
          </ul>
          <p className="mt-5 mb-2 text-sm text-muted-foreground">{t(moves ? 'rules.thenTransfer' : 'rules.then')}</p>
          <div className="flex items-center gap-3">
            {moves ? <TransferMark /> : <CategoryMark category={category} />}
            <span className="min-w-0 wrap-break-word">{moves ? given : category?.path}</span>
          </div>
        </div>
        <SwitchField label={t('rules.use')} hint={t('rules.useHint')} checked={rule.on} onCheckedChange={onToggle} />
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-3">
          <dt className="text-muted-foreground">{t('rules.sorted')}</dt>
          <dd className="text-right tabular-nums">{t('transactions.found', { count: rule.payments })}</dd>
          {rule.last && (
            <>
              <dt className="text-muted-foreground">{t('rules.last')}</dt>
              <dd className="text-right tabular-nums">{formatDate(rule.last, i18n.language)}</dd>
            </>
          )}
          {rule.pack && (
            <>
              <dt className="text-muted-foreground">{t('rules.origin')}</dt>
              <dd className="text-right wrap-anywhere">{rule.pack}</dd>
            </>
          )}
        </dl>
        <div className="-ml-4 flex flex-col items-start">
          <Button type="button" variant="ghost" onClick={onChange}>
            <PencilIcon aria-hidden />
            {t('rules.change')}
          </Button>
          {used && (
            <Button type="button" variant="ghost" onClick={onOpenPayments}>
              <ListIcon aria-hidden />
              {t('rules.openPayments')}
            </Button>
          )}
          {!first && (
            <Button type="button" variant="ghost" onClick={onFirst}>
              <ArrowUpToLineIcon aria-hidden />
              {t('rules.moveFirst')}
            </Button>
          )}
        </div>
        <ConfirmDialog
          title={t('rules.deleteTitle', { name })}
          text={used ? t(moves ? 'rules.deleteTransfers' : 'rules.deleteText', { count: rule.payments }) : t('rules.deleteUnused')}
          action={t(!used ? 'rules.delete' : moves ? 'rules.deleteUndo' : 'rules.deleteClear')}
          onConfirm={() => onDelete(used)}
          other={used ? { action: t('rules.deleteKeep'), onConfirm: () => onDelete(false) } : undefined}
        >
          <Button type="button" variant="destructive" className="self-start">
            {t('rules.delete')}
          </Button>
        </ConfirmDialog>
      </div>
    </FormSheet>
  )
}
