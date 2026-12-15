import { PlusIcon, XIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { MoneyField } from '@/components/MoneyField'
import { SelectField } from '@/components/SelectField'
import { WordsField } from '@/components/WordsField'
import { Button } from '@/components/ui/button'
import { AMOUNTS, type Condition, FITS, PLACES } from '@/lib/rules'
import { DIRECTIONS, type Transaction } from '@/lib/transactions'

type Kind = Condition['kind']
const KINDS: Kind[] = ['text', 'direction', 'account', 'amount']

type Props = {
  conditions: Condition[]
  onChange: (conditions: Condition[]) => void
  accounts: { id: number; name: string }[]
  /** New conditions start with what this payment has. */
  payment?: Transaction
}

/** What payments a rule is for, line by line. All lines must fit. */
export function ConditionList({ conditions, onChange, accounts, payment }: Props) {
  const { t } = useTranslation()
  const put = (index: number, next: Condition) => onChange(conditions.map((c, i) => (i === index ? next : c)))

  const fresh: Record<Kind, Condition> = {
    text: { kind: 'text', place: 'any', fit: 'contains', words: [] },
    direction: { kind: 'direction', direction: payment && payment.amount > 0 ? 'in' : 'out' },
    account: { kind: 'account', account: payment?.account ?? accounts[0]?.id },
    amount: { kind: 'amount', fit: 'is', amount: Math.abs(payment?.amount ?? 0) },
  }
  // There may be several about the words; of the others one of a kind says everything.
  const missing = KINDS.filter(
    (kind) => kind === 'text' || (!conditions.some((c) => c.kind === kind) && (kind !== 'account' || accounts.length > 1)),
  )

  return (
    <div className="flex flex-col gap-3">
      {conditions.map((condition, i) => (
        <div key={i} role="group" aria-label={t(`rules.kinds.${condition.kind}`)} className="flex flex-col gap-2">
          {i > 0 && <p className="text-sm text-muted-foreground">{t('rules.and')}</p>}
          <Line
            condition={condition}
            accounts={accounts}
            onChange={(next) => put(i, next)}
            remove={
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={t('rules.removeCondition')}
                onClick={() => onChange(conditions.filter((_, at) => at !== i))}
              >
                <XIcon aria-hidden />
              </Button>
            }
          />
        </div>
      ))}
      <div role="group" aria-label={t('rules.addCondition')} className="-ml-3 flex flex-wrap">
        {missing.map((kind) => (
          <Button key={kind} type="button" variant="ghost" className="px-3!" onClick={() => onChange([...conditions, fresh[kind]])}>
            <PlusIcon aria-hidden />
            {t(`rules.kinds.${kind}`)}
          </Button>
        ))}
      </div>
    </div>
  )
}

type LineProps = {
  condition: Condition
  accounts: Props['accounts']
  onChange: (next: Condition) => void
  remove: ReactNode
}

function Line({ condition, accounts, onChange, remove }: LineProps) {
  const { t } = useTranslation()
  const row = (choices: ReactNode) => (
    <div className="flex items-center gap-2">
      <div className="grid min-w-0 flex-1 gap-2 *:min-w-0 sm:auto-cols-fr sm:grid-flow-col">{choices}</div>
      {remove}
    </div>
  )

  switch (condition.kind) {
    case 'text':
      return (
        <>
          {row(
            <>
              <SelectField
                compact
                label={t('rules.place')}
                options={PLACES.map((value) => ({ value, label: t(`rules.places.${value}`) }))}
                value={condition.place}
                onValueChange={(place) => onChange({ ...condition, place })}
              />
              <SelectField
                compact
                label={t('rules.fit')}
                options={FITS.map((value) => ({ value, label: t(`rules.fits.${value}`) }))}
                value={condition.fit}
                onValueChange={(fit) => onChange({ ...condition, fit })}
              />
            </>,
          )}
          <WordsField label={t('rules.kinds.text')} words={condition.words} onChange={(words) => onChange({ ...condition, words })} />
        </>
      )
    case 'direction':
      return row(
        <SelectField
          compact
          label={t('transactions.direction')}
          options={DIRECTIONS.map((value) => ({ value, label: t(`transactions.directions.${value}`) }))}
          value={condition.direction}
          onValueChange={(direction) => onChange({ ...condition, direction })}
        />,
      )
    case 'account':
      return row(
        <SelectField
          compact
          label={t('transactions.account')}
          options={accounts.map(({ id, name }) => ({ value: id, label: name }))}
          value={condition.account}
          onValueChange={(account) => onChange({ ...condition, account })}
        />,
      )
    case 'amount':
      return (
        <>
          {row(
            <SelectField
              compact
              label={t('rules.kinds.amount')}
              options={AMOUNTS.map((value) => ({ value, label: t(`rules.amounts.${value}`) }))}
              value={condition.fit}
              onValueChange={(fit) => onChange({ ...condition, fit, to: fit === 'between' ? condition.amount : undefined })}
            />,
          )}
          <div className="flex gap-2 *:min-w-0 *:flex-1">
            <MoneyField
              compact
              label={t(condition.fit === 'between' ? 'rules.from' : 'rules.kinds.amount')}
              value={condition.amount}
              onValueChange={(amount) => onChange({ ...condition, amount: Math.abs(amount ?? 0) })}
            />
            {condition.fit === 'between' && (
              <MoneyField
                compact
                label={t('rules.to')}
                value={condition.to}
                onValueChange={(to) => onChange({ ...condition, to: Math.abs(to ?? 0) })}
              />
            )}
          </div>
        </>
      )
  }
}
