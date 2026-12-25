import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { LongList } from '@/components/LongList'
import { Message } from '@/components/Message'
import { PeriodDots } from '@/components/PeriodDots'
import { SwitchField } from '@/components/SwitchField'
import { TogglePill } from '@/components/TogglePill'
import { Checkbox } from '@/components/ui/checkbox'
import type { CategoryView } from '@/lib/categories'
import { partOf } from '@/lib/debts'
import { formatDate, formatMoney } from '@/lib/format'
import { type Extras, groupOf, type Match, type Preview, type ResultKind, type Wording } from '@/lib/rules'
import { paymentName, type Transaction } from '@/lib/transactions'

const GROUPS = ['change', 'unknown', 'lost', 'same', 'manual', 'other'] as const
const STEP = 50

type Props = {
  preview: Preview
  categories: Map<number, CategoryView>
  /** What the rule gives. */
  kind?: ResultKind
  /** The name of the account on the other side of a payment that is a transfer now. */
  otherOf: (transaction: Transaction) => string | undefined
  debtOf: Wording['debtOf']
  seriesOf?: Wording['seriesOf']
  extras: Extras
  onExtras: (extras: Extras) => void
}

const LOST = { category: 'rules.lostHint', transfer: 'rules.lostTransferHint', debt: 'rules.lostDebtHint', series: 'rules.lostSeriesHint', tags: 'rules.lostTagsHint' } as const

const toggle = (ids: number[], id: number) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

/** The payments that fit a rule, before it is saved: which ones change, which do not, and why. */
export function RulePreview({ preview, kind = 'category', extras, onExtras, ...names }: Props) {
  const { checked, matches, pattern } = preview
  const { t, i18n } = useTranslation()
  const [chosen, setChosen] = useState<Match['group']>()
  const groups = GROUPS.map((group) => ({ group, list: matches.filter((m) => m.group === group) })).filter(
    ({ list }) => list.length > 0,
  )
  const shown = groups.find(({ group }) => group === chosen) ?? groups[0]
  const left = matches.filter((m) => groupOf(m, extras) === 'change' && extras.except.includes(m.transaction.id)).length

  if (!shown) {
    return (
      <div>
        <p className="text-lg">{t('rules.noMatches')}</p>
        <p className="mt-1 text-muted-foreground">{t('rules.noMatchesHint', { count: checked })}</p>
      </div>
    )
  }

  const line = (match: Match) => (
    <Line
      key={match.transaction.id}
      match={match}
      {...names}
      kind={kind}
      changes={groupOf(match, extras) === 'change'}
      ticked={!extras.except.includes(match.transaction.id)}
      onTick={() => onExtras({ ...extras, except: toggle(extras.except, match.transaction.id) })}
    />
  )
  const winners = [...new Map(shown.list.flatMap(({ rule }) => (rule ? [[rule.id, rule]] : []))).values()]

  return (
    <div className="flex flex-col gap-4">
      {kind === 'series' && (
        <div className="flex flex-col gap-3">
          <p className="text-pretty">
            {pattern
              ? [
                  t(`recurring.every.${pattern.every}`),
                  pattern.varies
                    ? t('recurring.about', { amount: formatMoney(pattern.amount, i18n.language) })
                    : formatMoney(pattern.amount, i18n.language),
                ].join(' · ')
              : t('recurring.noPattern')}
          </p>
          {pattern && (
            <PeriodDots
              dates={matches.filter((m) => m.group !== 'lost').map((m) => m.transaction.date)}
              every={pattern.every}
            />
          )}
        </div>
      )}
      {/* When all of them change, the title of the page says it already. */}
      {(groups.length > 1 || shown.group !== 'change') && (
        <div role="group" aria-label={t('rules.matches')} className="flex flex-wrap gap-2">
          {groups.map(({ group, list }) => (
            <TogglePill key={group} pressed={group === shown.group} onClick={() => setChosen(group)}>
              {t(`rules.groups.${group}`)} <span className="tabular-nums">{list.length}</span>
            </TogglePill>
          ))}
        </div>
      )}
      {left > 0 && <Message title={t('rules.leftOut', { count: left })}>{t('rules.leftOutHint')}</Message>}
      {shown.group === 'lost' && <p className="text-muted-foreground">{t(LOST[kind])}</p>}
      {shown.group === 'unknown' && <p className="text-pretty text-muted-foreground">{t('rules.unknownHint')}</p>}
      {shown.group === 'manual' && (
        <SwitchField
          label={t('rules.changeManual')}
          hint={t('rules.changeManualHint')}
          checked={extras.manual}
          onCheckedChange={(manual) => onExtras({ ...extras, manual })}
        />
      )}
      {shown.group === 'other' ? (
        winners.map((rule) => (
          <section key={rule.id} aria-label={rule.name}>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
              <p className="min-w-0 text-pretty wrap-break-word">{t('rules.otherDecides', { rule: rule.name })}</p>
              <div className="w-full">
                <SwitchField
                  label={t('rules.putFirst')}
                  checked={extras.before.includes(rule.id)}
                  onCheckedChange={() => onExtras({ ...extras, before: toggle(extras.before, rule.id) })}
                />
              </div>
            </div>
            <LongList step={STEP} items={shown.list.filter((m) => m.rule?.id === rule.id)}>
              {line}
            </LongList>
          </section>
        ))
      ) : (
        <LongList key={shown.group} step={STEP} items={shown.list}>
          {line}
        </LongList>
      )}
      <p className="text-sm text-muted-foreground">{t('rules.checked', { count: checked })}</p>
    </div>
  )
}

type LineProps = Pick<Props, 'categories' | 'otherOf' | 'debtOf' | 'seriesOf'> & {
  kind: ResultKind
  match: Match
  /** Saving changes it, unless it is unticked. */
  changes: boolean
  ticked: boolean
  onTick: () => void
}

function Line({ match, kind, categories, otherOf, debtOf, seriesOf, changes, ticked, onTick }: LineProps) {
  const { transaction, group, side, debt } = match
  const { t, i18n } = useTranslation()
  const id = useId()
  const { who, description, date, amount, category, series } = transaction
  const moves = group !== 'same' && group !== 'lost'
  // A recurring payment and a tag have the category beside them: that does not change.
  const there = moves && kind !== 'series' && kind !== 'tags'
  const account = there ? otherOf(transaction) : undefined
  const now = there && category !== undefined ? categories.get(category)?.path : undefined
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const details = [formatDate(date, i18n.language), who && description].filter(Boolean).join(' · ')
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere">{paymentName(transaction, t)}</span>
        <span className="block text-sm text-muted-foreground">{details}</span>
        {side && (
          <span className="block text-sm text-muted-foreground">
            {typeof side === 'object'
              ? t('transfers.joined', {
                  name: paymentName(side, t),
                  date: formatDate(side.date, i18n.language),
                })
              : t(`transfers.sides.${side}`)}
          </span>
        )}
        {debt && (
          <span className="block text-sm text-muted-foreground">
            {debtOf(debt.id)}:{' '}
            {partOf({ amount, debt }) === 'both'
              ? t('debts.split', { principal: money(Math.abs(amount) - debt.interest), interest: money(debt.interest) })
              : t(`debts.parts.${partOf({ amount, debt })}`)}
          </span>
        )}
        {there && transaction.debt && (
          <span className="block text-sm">
            {t(changes ? 'rules.wasDebt' : 'rules.staysDebt', { debt: debtOf(transaction.debt.id) })}
          </span>
        )}
        {moves && kind === 'series' && series !== undefined && (
          <span className="block text-sm">
            {t(changes ? 'rules.wasSeries' : 'rules.staysSeries', { name: seriesOf?.(series) })}
          </span>
        )}
        {account && (
          <span className="block text-sm">{t(changes ? 'rules.wasTransfer' : 'rules.staysTransfer', { account })}</span>
        )}
        {now && <span className="block text-sm">{t(changes ? 'rules.was' : 'rules.stays', { category: now })}</span>}
      </span>
      <span className={`shrink-0 self-start tabular-nums ${amount > 0 ? 'text-positive' : ''}`}>
        {amount > 0 && '+'}
        {money(amount)}
      </span>
    </>
  )
  const look = '-mx-3 flex min-h-14 items-center gap-4 rounded-2xl px-3 py-2'
  if (!changes) return <li className={look}>{content}</li>
  return (
    <li>
      <label htmlFor={id} className={`${look} cursor-pointer transition-colors hover:bg-accent ${ticked ? '' : 'text-muted-foreground'}`}>
        <Checkbox id={id} checked={ticked} onCheckedChange={onTick} />
        {content}
      </label>
    </li>
  )
}
