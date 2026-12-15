import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { LongList } from '@/components/LongList'
import { Message } from '@/components/Message'
import { SwitchField } from '@/components/SwitchField'
import { TogglePill } from '@/components/TogglePill'
import { Checkbox } from '@/components/ui/checkbox'
import type { CategoryView } from '@/lib/categories'
import { formatDate, formatMoney } from '@/lib/format'
import { type Extras, groupOf, type Match, type Preview } from '@/lib/rules'

const GROUPS = ['change', 'lost', 'same', 'manual', 'other'] as const
const STEP = 50

type Props = {
  preview: Preview
  categories: Map<number, CategoryView>
  extras: Extras
  onExtras: (extras: Extras) => void
}

const toggle = (ids: number[], id: number) => (ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id])

/** The payments that fit a rule, before it is saved: which ones change, which do not, and why. */
export function RulePreview({ preview: { checked, matches }, categories, extras, onExtras }: Props) {
  const { t } = useTranslation()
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
      categories={categories}
      changes={groupOf(match, extras) === 'change'}
      ticked={!extras.except.includes(match.transaction.id)}
      onTick={() => onExtras({ ...extras, except: toggle(extras.except, match.transaction.id) })}
    />
  )
  const winners = [...new Map(shown.list.flatMap(({ rule }) => (rule ? [[rule.id, rule]] : []))).values()]

  return (
    <div className="flex flex-col gap-4">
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
      {shown.group === 'lost' && <p className="text-muted-foreground">{t('rules.lostHint')}</p>}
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
              <TogglePill
                pressed={extras.before.includes(rule.id)}
                onClick={() => onExtras({ ...extras, before: toggle(extras.before, rule.id) })}
              >
                {t('rules.putFirst')}
              </TogglePill>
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

type LineProps = {
  match: Match
  categories: Map<number, CategoryView>
  /** Saving changes it, unless it is unticked. */
  changes: boolean
  ticked: boolean
  onTick: () => void
}

function Line({ match: { transaction, group }, categories, changes, ticked, onTick }: LineProps) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const { who, description, date, amount, category } = transaction
  const now = category === undefined || group === 'same' || group === 'lost' ? undefined : categories.get(category)?.path
  const details = [formatDate(date, i18n.language), who && description].filter(Boolean).join(' · ')
  const content = (
    <>
      <span className="min-w-0 flex-1">
        <span className="block wrap-anywhere">{who || description || t('transactions.noName')}</span>
        <span className="block text-sm text-muted-foreground">{details}</span>
        {now && <span className="block text-sm">{t(changes ? 'rules.was' : 'rules.stays', { category: now })}</span>}
      </span>
      <span className={`shrink-0 self-start tabular-nums ${amount > 0 ? 'text-positive' : ''}`}>
        {amount > 0 && '+'}
        {formatMoney(amount, i18n.language)}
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
