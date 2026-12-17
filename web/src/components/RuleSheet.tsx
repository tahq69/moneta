import { ArrowUpToLineIcon, ListIcon, PencilIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ConfirmDialog } from '@/components/ConfirmDialog'
import { FormSheet } from '@/components/FormSheet'
import { ResultMark } from '@/components/Mark'
import { SwitchField } from '@/components/SwitchField'
import { TagChips } from '@/components/TagChip'
import { Button } from '@/components/ui/button'
import type { CategoryView } from '@/lib/categories'
import type { Debt } from '@/lib/debts'
import { formatDate } from '@/lib/format'
import { describeCondition, kindOf, resultName, type Rule, ruleName, type Wording } from '@/lib/rules'
import type { Tag } from '@/lib/tags'

type Props = {
  rule: Rule
  category?: CategoryView
  accountOf: Wording['accountOf']
  seriesOf?: Wording['seriesOf']
  debts: Debt[]
  tags?: Tag[]
  /** It is the first one already. */
  first?: boolean
  onToggle: (on: boolean) => void
  onChange: () => void
  /** Missing: its place does not matter. */
  onFirst?: () => void
  onOpenPayments: () => void
  /** `clear`: the payments it sorted lose their category, and other rules may sort them. */
  onDelete: (clear: boolean) => void
}

const WORDS = {
  category: { then: 'rules.then', has: 'rules.deleteText', clear: 'rules.deleteClear', keep: 'rules.deleteKeep' },
  transfer: { then: 'rules.thenTransfer', has: 'rules.deleteTransfers', clear: 'rules.deleteUndo', keep: 'rules.deleteOnly' },
  debt: { then: 'rules.thenDebt', has: 'rules.deleteDebts', clear: 'rules.deleteDebtsUndo', keep: 'rules.deleteDebtsKeep' },
  series: { then: 'rules.thenSeries', has: 'rules.deleteSeries', clear: 'rules.deleteSeriesUndo', keep: 'rules.deleteSeriesKeep' },
  tags: { then: 'rules.thenTags', has: 'rules.deleteTags', clear: 'rules.deleteTagsUndo', keep: 'rules.deleteTagsKeep' },
} as const

/** One rule in words, and everything that can be done with it. */
export function RuleSheet({ open, onClose, ...props }: Props & { open: boolean; onClose: () => void }) {
  const { rule, category, accountOf, seriesOf, debts, tags = [], first, onToggle, onChange, onFirst, onOpenPayments, onDelete } = props
  const { t, i18n } = useTranslation()
  const debtOf = (id: number) => debts.find((d) => d.id === id)?.name ?? ''
  const wording = { t, language: i18n.language, accountOf, debtOf, seriesOf, tagOf: (id: number) => tags.find((tag) => tag.id === id)?.name }
  const given = resultName(rule, () => category?.name, wording)
  const name = ruleName(rule, given, wording)
  const used = rule.payments > 0
  const kind = kindOf(rule)
  const words = WORDS[kind]
  const added = tags.filter((tag) => rule.tags?.includes(tag.id))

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
          <p className="mt-5 mb-2 text-sm text-muted-foreground">{t(words.then)}</p>
          <div className="flex items-center gap-3">
            <ResultMark result={rule} category={category} debts={debts} tags={tags} />
            <span className="min-w-0 wrap-break-word">{kind === 'category' ? category?.path : given}</span>
          </div>
          {kind !== 'tags' && added.length > 0 && (
            <>
              <p className="mt-5 mb-2 text-sm text-muted-foreground">{t('rules.thenAlso')}</p>
              <TagChips tags={added} all />
            </>
          )}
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
          {!first && onFirst && (
            <Button type="button" variant="ghost" onClick={onFirst}>
              <ArrowUpToLineIcon aria-hidden />
              {t('rules.moveFirst')}
            </Button>
          )}
        </div>
        <ConfirmDialog
          title={t('rules.deleteTitle', { name })}
          text={used ? t(words.has, { count: rule.payments }) : t('rules.deleteUnused')}
          action={t(used ? words.clear : 'rules.delete')}
          onConfirm={() => onDelete(used)}
          other={used ? { action: t(words.keep), onConfirm: () => onDelete(false) } : undefined}
        >
          <Button type="button" variant="destructive" className="self-start">
            {t('rules.delete')}
          </Button>
        </ConfirmDialog>
      </div>
    </FormSheet>
  )
}
