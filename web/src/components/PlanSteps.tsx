import { useId } from 'react'
import { useTranslation } from 'react-i18next'

import { type Cost, type Course, type Debt, type PlanStep, planSteps, type Then } from '@/lib/debts'
import { formatMoney, formatMonth } from '@/lib/format'

type Props = {
  /** What the plan does. */
  course: Course
  /** Only the usual payments: what the plan saves is compared with it. */
  baseline: Course
  /** Those that are not paid off. */
  debts: Pick<Debt, 'id' | 'name' | 'left' | 'payment'>[]
  /** The amounts are still those of the plan before. */
  waiting?: boolean
}

/**
 * A plan in words and numbers: what to pay each month, where the money of a finished debt goes, what each debt costs
 * in interest and what the plan saves, when all is done.
 */
export function PlanSteps({ course, baseline, debts, waiting }: Props) {
  const { t, i18n } = useTranslation()
  const id = useId()
  const { steps, varies } = planSteps(course, baseline, debts)
  if (!steps.length) return null

  const money = (cents: number) => formatMoney(cents, i18n.language)
  const name = (debtId?: number) => debts.find((d) => d.id === debtId)?.name

  /** `key`: costOf (one debt of several), single (the only one), total (all of them). */
  const costText = (cost: Cost, key: 'costOf' | 'single' | 'total') => {
    const interest = money(cost.interest)
    if (cost.saved === undefined) return t(`debts.how.${key}Never`, { interest })
    return cost.saved > 0 ? t(`debts.how.${key}`, { interest, saved: money(cost.saved) }) : t(`debts.how.${key}NoSaving`, { interest })
  }
  const thenText = (then: Then, debt: number) => {
    const done = name(debt)
    switch (then.kind) {
      case 'more':
        return t('debts.how.more', {
          name: name(then.to),
          amount: money(then.amount),
          before: money(then.before),
          freed: money(then.freed),
          done,
        })
      case 'freed':
        return t('debts.how.freed', { name: name(then.to), amount: money(then.amount), done })
      case 'moves':
        return t('debts.how.moves', { name: name(then.to), amount: money(then.amount) })
      case 'kept':
        return t('debts.how.kept', { amount: money(debts.find((d) => d.id === debt)?.payment ?? 0) })
    }
  }

  /** What happens, and below it more quietly what it costs; the total in the end stands out. */
  const textOf = (step: PlanStep): { main: string; costs: string[]; total?: string } => {
    switch (step.kind) {
      case 'start':
        return {
          main:
            step.onTop.amount > 0
              ? t('debts.how.start', { amount: money(step.onTop.amount), name: name(step.onTop.to) })
              : t('debts.how.startUsual'),
          costs: [],
        }
      case 'done':
        return {
          main: [t('debts.how.done', { name: name(step.debt) }), step.then && thenText(step.then, step.debt)].filter(Boolean).join(' '),
          costs: step.cost ? [costText(step.cost, 'costOf')] : [],
        }
      case 'free':
        return step.last
          ? {
              main: t('debts.how.last', { name: name(step.last.debt) }),
              costs: step.last.cost ? [costText(step.last.cost, 'costOf')] : [],
              total: costText(step.total, 'total'),
            }
          : { main: t('debts.how.free'), costs: [], total: costText(step.total, 'single') }
    }
  }

  return (
    <section aria-labelledby={id} className="@container flex flex-col gap-3">
      <h3 id={id} className="font-medium">
        {t('debts.how.title')}
      </h3>
      <ol className={`flex flex-col gap-3 transition-colors ${waiting ? 'text-muted-foreground' : ''}`}>
        {steps.map((step) => {
          const { main, costs, total } = textOf(step)
          return (
            <li key={`${step.kind}-${step.month}-${step.kind === 'done' ? step.debt : ''}`} className="grid gap-x-4 @md:grid-cols-[10rem_1fr]">
              <span className="text-muted-foreground tabular-nums">
                {step.kind === 'start' ? t('debts.how.now') : formatMonth(step.month, i18n.language)}
              </span>
              <span className="flex flex-col gap-0.5">
                <span className="text-pretty">{main}</span>
                {costs.map((cost) => (
                  <span key={cost} className="text-sm text-pretty text-muted-foreground">
                    {cost}
                  </span>
                ))}
                {total && <span className="font-medium text-pretty">{total}</span>}
              </span>
            </li>
          )
        })}
      </ol>
      {varies && <p className="text-sm text-pretty text-muted-foreground">{t('debts.how.varies')}</p>}
    </section>
  )
}
