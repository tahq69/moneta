import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { DebtField } from '@/components/DebtField'
import { FormError } from '@/components/FormError'
import { MoneyField } from '@/components/MoneyField'
import { PlanSteps } from '@/components/PlanSteps'
import { RadioList } from '@/components/RadioList'
import { SubmitButton } from '@/components/SubmitButton'
import { Button } from '@/components/ui/button'
import { type Debt, type Payoff, type Plan, STRATEGIES } from '@/lib/debts'
import { formatMoney, formatMonth } from '@/lib/format'

type Props = {
  /** Only those that are not paid off. */
  debts: Debt[]
  plan: Plan
  /** Shows what another plan would do; nothing is saved. */
  onChange: (plan: Plan) => void
  /** What the plan does, and the same money with the other strategies. */
  payoff: Payoff
  /** It is not the saved one. */
  changed: boolean
  /** The amounts are still those of the plan before. */
  waiting: boolean
  onSave: () => Promise<unknown>
  /** Back to the saved one. */
  onReset: () => void
}

/** How the family pays its debts: how much more than it has to, and which debt gets it. */
export function PlanForm({ debts, plan, onChange, payoff, changed, waiting, onSave, onReset }: Props) {
  const { t, i18n } = useTranslation()
  const [valid, setValid] = useState(true)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string>()
  // The field writes its own text, so it starts again when people go back to the saved plan.
  const [round, setRound] = useState(0)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  async function save() {
    setPending(true)
    setError(undefined)
    try {
      await onSave()
    } catch (problem) {
      setError((problem as Error).message)
    } finally {
      setPending(false)
    }
  }

  return (
    <form
      className="flex max-w-2xl flex-col gap-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (valid && changed) void save()
      }}
    >
      <div className="max-w-xs">
        <MoneyField
          key={round}
          label={t('debts.extra')}
          hint={t('debts.extraHint', { amount: money(debts.reduce((sum, d) => sum + d.payment, 0)) })}
          value={valid ? plan.extra : undefined}
          onValueChange={(extra) => {
            setValid(extra !== undefined && extra >= 0)
            if (extra !== undefined && extra >= 0) onChange({ ...plan, extra })
          }}
        />
      </div>
      <div aria-busy={waiting}>
        <RadioList
          label={t('debts.strategy')}
          options={STRATEGIES.map((value) => {
            const { free, interest } = payoff.strategies[value]
            return {
              value,
              title: t(`debts.strategies.${value}`),
              detail: t(`debts.strategyHints.${value}`),
              end: (
                <span className={`block text-right transition-colors ${waiting ? 'text-muted-foreground' : ''}`}>
                  {free ? formatMonth(free, i18n.language) : t('debts.never')}
                  {free && (
                    <span className="block text-sm text-muted-foreground">
                      {t('debts.interestAmount', { amount: money(interest) })}
                    </span>
                  )}
                </span>
              ),
            }
          })}
          value={plan.strategy}
          onValueChange={(strategy) => onChange({ ...plan, strategy, debt: strategy === 'one' ? (plan.debt ?? dearest(debts)) : plan.debt })}
        />
      </div>
      {plan.strategy === 'one' && (
        <div className="max-w-xs">
          <DebtField
            label={t('debts.which')}
            debts={debts}
            value={plan.debt ?? dearest(debts)}
            onValueChange={(debt) => typeof debt === 'number' && onChange({ ...plan, debt })}
          />
        </div>
      )}
      <PlanSteps course={payoff.plan} baseline={payoff.baseline} debts={debts} waiting={waiting} />
      <FormError message={error} />
      {changed && (
        <div className="flex flex-wrap gap-2">
          <SubmitButton pending={pending}>{t('debts.savePlan')}</SubmitButton>
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              setValid(true)
              setRound(round + 1)
              onReset()
            }}
          >
            {t('debts.resetPlan')}
          </Button>
        </div>
      )}
    </form>
  )
}

/** The one with the highest rate. */
const dearest = (debts: Debt[]) => debts.toSorted((a, b) => b.rate - a.rate)[0]?.id
