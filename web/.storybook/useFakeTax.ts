import { useState } from 'react'

import type { Account } from '@/lib/accounts'
import type { SavingsYear } from '@/lib/savings'
import {
  type CountedPayment,
  isTaxKind,
  TAX_KINDS,
  type TaxChoice,
  type TaxKind,
  type TaxPayment,
  type TaxPerson,
  type TaxQuestion,
  type TaxReport,
  type TaxStage,
} from '@/lib/tax'
import type { Transaction } from '@/lib/transactions'

import { savingsYears } from './fakeSavings'
import { taxByPayee, taxChoices, taxLimits } from './fakeTax'
import type { useFakeTransactions } from './useFakeTransactions'

type Options = {
  today: string
  payments: ReturnType<typeof useFakeTransactions>
  accounts: Account[]
  savings?: SavingsYear[]
  /** The newest year whose rules Moneta knows. */
  known?: number
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))

/** The tax refund by year, on the payments of the story. Stands in for the server. */
export function useFakeTax({ today, payments, accounts, savings = savingsYears, known = 9999, refuse }: Options) {
  const [choices, setChoices] = useState(taxChoices)
  const { categories } = payments
  const now = Number(today.slice(0, 4))
  const ruleOf = (id?: number) => categories.find((c) => c.id === id)?.tax

  /** What a payment counts as. Undefined: Moneta has to ask. */
  function choiceOf(x: Transaction): TaxChoice | undefined {
    const said = choices[x.id] ?? (x.who ? taxByPayee[x.who] : undefined)
    if (said) return said
    const rule = x.transfer || x.debt ? undefined : ruleOf(x.category)
    if (!rule) return { kind: 'none' }
    if (rule === 'ask') return undefined
    const owner = accounts.find((a) => a.id === x.account)?.owner
    return { kind: rule, person: owner === 'shared' ? undefined : owner }
  }

  const paidIn = savings.flatMap(({ moves }) =>
    moves.flatMap((move): (TaxPayment & { choice?: TaxChoice })[] => {
      const pot = accounts.find((a) => a.id === move.to)
      if (!pot?.tax || move.date > today) return []
      return [{ id: move.id, date: move.date, who: pot.bank, account: typeof move.from === 'number' ? move.from : pot.id, amount: move.amount, choice: choices[move.id] ?? taxByPayee[pot.bank] }]
    }),
  )
  const all = [
    ...payments.everything
      // What was paid into a savings account is among the moves below.
      .filter((x) => !x.mirror && !x.transfer)
      .map((x) => ({ id: x.id, date: x.date, who: x.who, description: x.description, account: x.account, amount: -x.amount, choice: choiceOf(x) })),
    ...paidIn,
  ].toSorted((a, b) => b.date.localeCompare(a.date))
  const counted = all.flatMap(({ choice, ...x }): CountedPayment[] =>
    choice && isTaxKind(choice.kind) && choice.person ? [{ ...x, kind: choice.kind, person: choice.person }] : [],
  )
  const years = [...new Set([now, ...counted.map((x) => Number(x.date.slice(0, 4)))])]
  const inYear = (year: number) => (x: { date: string }) => x.date.startsWith(String(year))

  function questionsOf(year: number): TaxQuestion[] {
    const open = all.filter(inYear(year)).filter(({ choice }) => !choice || (choice.kind !== 'none' && !choice.person))
    const groups = new Map<string, TaxQuestion>()
    for (const { choice, ...x } of open) {
      const who = x.who ?? x.description ?? ''
      const kind = choice && isTaxKind(choice.kind) ? choice.kind : undefined
      const id = `${year} ${who} ${kind}`
      groups.set(id, { id, who, kind, payments: [...(groups.get(id)?.payments ?? []), x] })
    }
    return [...groups.values()]
  }

  /** @param left what was over the limit before, by year: the oldest is used first, and after three years it is gone. */
  function personIn(person: number, year: number, left: { year: number; amount: number }[]) {
    const own = counted.filter((x) => x.person === person && inYear(year)(x))
    const sum = (kind: TaxKind) => Math.max(0, own.filter((x) => x.kind === kind).reduce((total, x) => total + x.amount, 0))
    const sums = Object.fromEntries(TAX_KINDS.map((kind) => [kind, sum(kind)] as const).filter(([, amount]) => amount > 0))
    const limits = taxLimits(year)
    const donated = Math.min(limits.joint, sum('donation'))
    let room = limits.joint - donated
    const usable = left.filter((l) => l.year >= year - 3)
    const after = [...usable, { year, amount: sum('health') + sum('learning') }].flatMap((l) => {
      const used = Math.min(room, l.amount)
      room -= used
      return l.amount > used ? [{ year: l.year, amount: l.amount - used }] : []
    })
    const result: TaxPerson = {
      person,
      payments: own,
      sums,
      earlier: usable.reduce((total, l) => total + l.amount, 0),
      joint: limits.joint - room,
      savings: Math.min(limits.savings, sum('pension') + sum('life')),
      next: after.filter((l) => l.year >= year - 2).reduce((total, l) => total + l.amount, 0),
    }
    return { result, after }
  }

  function report(year: number): TaxReport {
    const people = [...new Set(counted.map((x) => x.person))].toSorted((a, b) => a - b).flatMap((person) => {
      let left: { year: number; amount: number }[] = []
      for (let y = Math.min(...years); y < year; y++) left = personIn(person, y, left).after
      const { result } = personIn(person, year, left)
      return result.payments.length || result.earlier ? [result] : []
    })
    const limits = { ...taxLimits(year), year: Math.min(year, known) }
    const stage: TaxStage = today < `${year + 1}-03-01` ? 'running' : year < now - 3 ? 'late' : 'open'
    return {
      year,
      years,
      stage,
      limits,
      people,
      back: people.reduce((total, p) => total + Math.round(((p.joint + p.savings) * limits.rate) / 10_000), 0),
      questions: questionsOf(year),
      file: `data:text/csv;charset=utf-8,${encodeURIComponent(
        people
          .flatMap((p) => p.payments)
          .map((x) => [x.date, x.person, x.kind, x.who, (x.amount / 100).toFixed(2)].join(';'))
          .join('\n'),
      )}`,
    }
  }

  async function onChoose(ids: number[], choice: TaxChoice) {
    await soon()
    if (refuse) throw new Error(refuse)
    setChoices((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, choice])) }))
    return {
      undo: async () => {
        await soon()
        setChoices(choices)
      },
    }
  }

  return {
    report,
    choiceOf,
    years: years
      .toSorted((a, b) => b - a)
      .map(report)
      .map(({ year, stage, back, questions }) => ({ year, stage, back, questions: questions.length })),
    onChoose,
  }
}
