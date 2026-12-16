import { useState } from 'react'

import type { Source } from '@/components/SourceField'
import {
  type Course,
  type Debt,
  type DebtDetails,
  type DebtFields,
  debtInText,
  type DebtPayment,
  type DebtsOverview,
  type Instalment,
  type InstalmentFields,
  monthlyInterest,
  type Once,
  type Plan,
  type Progress,
  type ScheduleLine,
  type ScheduleReading,
  type ScheduleRole,
  type ScheduleSettings,
  type Step,
  sumOf,
  type UnknownLoan,
} from '@/lib/debts'
import { DATE_FORMATS, SEPARATORS } from '@/lib/imports'
import { type DebtLink, moveMonth, type Transaction } from '@/lib/transactions'

import {
  debts as someDebts,
  type FakeDebt,
  instalments,
  leftOf,
  olderDebtPayments,
  pastOf,
  payoff,
  plan as somePlan,
  schedule,
  simulate,
  SOON,
  START,
  TODAY,
} from './fakeDebts'
import { readAmount, readDate, splitCells } from './fakeStatements'
import { link } from './fakeTransfers'
import type { useFakeTransactions } from './useFakeTransactions'

type Row = InstalmentFields & { id: number }
type Options = {
  debts?: FakeDebt[]
  plan?: Plan
  /** Instalments by debt. Without it the car has the schedule of its lender. */
  schedules?: Record<number, InstalmentFields[]>
  payments: ReturnType<typeof useFakeTransactions>
  /** Saving is refused with this message. */
  refuse?: string
}

const soon = () => new Promise((resolve) => setTimeout(resolve, 200))
const NOW = TODAY.slice(0, 7)
const NEXT = moveMonth(NOW, 1)
const daysBetween = (from: string, to: string) => (Date.parse(to) - Date.parse(from)) / 864e5
const ofMonth = (list: Transaction[], month: string) => list.filter((x) => x.date.startsWith(month))
const interestOf = (list: Transaction[]) => list.reduce((sum, x) => sum + x.debt!.interest, 0)

/** Debts, the plan, schedules and their actions, on lists that live as long as the story. Stands in for the server. */
export function useFakeDebts({ debts: some = someDebts, plan: start = somePlan, schedules: given, payments, refuse }: Options) {
  const [saved, setSaved] = useState(some)
  const [plan, setPlan] = useState(start)
  const [schedules, setSchedules] = useState<Record<number, Row[]>>(() => {
    const car = some.find((d) => d.kind === 'leasing' && d.asOf === START)
    const all = given ?? (car ? { [car.id]: instalments(car, '2026-05') } : {})
    return Object.fromEntries(Object.entries(all).map(([id, rows]) => [id, rows.map((row, i) => ({ ...row, id: i + 1 }))]))
  })
  // Debts that are from today have no plan from before.
  const [since, setSince] = useState(() => (some.every((d) => d.closed || d.asOf === TODAY) ? TODAY : START))

  const all = [...olderDebtPayments, ...payments.transactions.filter((x) => x.debt)].toSorted((a, b) => a.date.localeCompare(b.date))
  const paymentsOf = (id: number) => all.filter((x) => x.debt!.id === id)
  const open = saved.filter((d) => !d.closed)
  const simple = open.map((d) => ({ id: d.id, rate: d.rate, payment: d.payment, left: leftOf(d, all) }))
  const current = payoff(simple, NEXT, plan)

  const dueIn = (debt: FakeDebt, month: string) =>
    schedules[debt.id]?.find((row) => row.date.startsWith(month))?.date ?? `${month}-${String(debt.day).padStart(2, '0')}`

  function look(debt: FakeDebt): Debt {
    const own = paymentsOf(debt.id)
    const interest = {
      year: interestOf(own.filter((x) => x.date.startsWith(TODAY.slice(0, 4)))),
      total: interestOf(own),
    }
    if (debt.closed) return { ...debt, left: 0, interest }
    const left = leftOf(debt, all)
    const rows = schedules[debt.id] ?? []
    const due = dueIn(debt, NOW)
    const paid = ofMonth(own, NOW).length > 0
    const date = paid || due < TODAY ? dueIn(debt, NEXT) : due
    const row = rows.find((r) => r.date === date)
    const usual = row ? row.principal + row.interest + row.fee : debt.payment
    return {
      ...debt,
      left,
      interest,
      next: { date, amount: Math.min(usual, left + monthlyInterest({ ...debt, left })) },
      missing: !paid && due > debt.asOf && daysBetween(due, TODAY) > SOON ? due : undefined,
      free: current.plan.months.find((m) => !m.left[debt.id])?.month,
      lastInstalment: rows.map((r) => r.date.slice(0, 7)).toSorted().at(-1),
    }
  }
  const debts = saved.map(look)

  /** Contract numbers in payments that nobody sorted and that no debt has. */
  function unknownLoans(): UnknownLoan[] {
    const loans = new Map<string, UnknownLoan>()
    for (const x of payments.transactions) {
      const reference = /\b[A-Z]{1,3}-\d{3,}\b/.exec(x.description ?? '')?.[0]
      if (!reference || x.amount > 0 || x.debt || x.category || x.transfer || debtInText(saved, x)) continue
      const old = loans.get(reference)
      loans.set(reference, { reference, lender: x.who ?? '', payments: (old?.payments ?? 0) + 1, last: old?.last ?? x.date })
    }
    return [...loans.values()]
  }

  /** What was planned when the plan was saved, and what came of it. */
  function progress(): Progress | undefined {
    if (since === TODAY) return undefined
    const then = saved.filter((d) => d.balance > 0)
    const first = moveMonth(since.slice(0, 7), 1)
    const planned = simulate(
      then.map((d) => ({ id: d.id, rate: d.rate, payment: d.payment, left: d.balance })),
      first,
      plan,
    ).months.map((m) => sumOf(m.left))
    const past = pastOf(then, all, first, NOW)
    const whole = then.reduce((sum, d) => sum + d.balance, 0)
    const left = sumOf(past.at(-1)!.left)
    // Where in the plan what is left today stands.
    const line = [whole, ...planned]
    const below = line.findIndex((cents) => cents <= left)
    const place = below > 0 ? below - 1 + (line[below - 1] - left) / (line[below - 1] - line[below]) : 0
    return {
      since,
      months: past.map((m, i) => ({ month: m.month, planned: planned[i] ?? 0, actual: sumOf(m.left) })),
      interest: past.reduce((sum, m) => sum + m.interest, 0),
      days: Math.round((place - past.length) * 30),
      steps: ([25, 50, 75, 100] as const).map((percent): Step => {
        const goal = whole * (1 - percent / 100)
        const reached = past.find((m) => sumOf(m.left) <= goal)
        const month = reached ?? current.plan.months.find((m) => sumOf(m.left) <= goal)
        return { percent, month: month?.month, done: !!reached }
      }),
    }
  }

  const overview: DebtsOverview = {
    today: TODAY,
    debts,
    plan,
    payoff: current,
    past: pastOf(open, all, since.slice(0, 7), NOW),
    progress: progress(),
    unknown: unknownLoans(),
  }

  function details(id: number): Omit<DebtDetails, 'rules'> | undefined {
    const debt = debts.find((d) => d.id === id)
    const plain = saved.find((d) => d.id === id)
    if (!debt || !plain) return undefined
    const own = paymentsOf(id)
    const months: Course['months'] = []
    let left = debt.left
    for (const m of current.plan.months) {
      if (left === 0) break
      const interest = monthlyInterest({ ...debt, left })
      months.push({ month: m.month, left: { [id]: m.left[id] }, paid: left + interest - m.left[id], interest })
      left = m.left[id]
    }
    return {
      debt,
      schedule: schedule(schedules[id] ?? [], plain.balance, own),
      payments: own.toReversed().map((transaction): DebtPayment => {
        const month = transaction.date.slice(0, 7)
        const list = ofMonth(own, month)
        const before = list.slice(0, list.indexOf(transaction)).reduce((sum, x) => sum - x.amount, 0)
        return before >= debt.payment ? { transaction, extra: true } : { transaction, due: dueIn(plain, month) }
      }),
      past: own.length ? pastOf([plain], own, moveMonth(own[0].date.slice(0, 7), -1), NOW) : [],
      course: { free: debt.free, interest: months.reduce((sum, m) => sum + m.interest, 0), months },
    }
  }

  async function answer() {
    await soon()
    if (refuse) throw new Error(refuse)
  }
  /** Does something, with a way back to how everything is now. */
  async function undoable(act: () => void) {
    await answer()
    const { transactions } = payments
    act()
    return {
      undo: async () => {
        await soon()
        setSaved(saved)
        setSchedules(schedules)
        payments.setTransactions(transactions)
      },
    }
  }
  const change = (id: number, fields: Partial<FakeDebt>) => setSaved(saved.map((d) => (d.id === id ? { ...d, ...fields } : d)))
  const setRows = (id: number, rows: Row[]) => setSchedules({ ...schedules, [id]: rows })

  return {
    debts,
    overview,
    details,
    actions: {
      async onPreview(draft: Plan, once?: Once) {
        await soon()
        return payoff(simple, NEXT, draft, once)
      },
      async onSavePlan(draft: Plan) {
        await answer()
        setPlan(draft)
        setSince(TODAY)
      },
      async onAdd(fields: DebtFields) {
        await answer()
        const debt: FakeDebt = { ...fields, id: Math.max(0, ...saved.map((d) => d.id)) + 1 }
        setSaved([...saved, debt])
        // The rule that goes by the contract number finds its payments now.
        payments.setTransactions((list) =>
          list.map((x) =>
            !x.debt && x.amount < 0 && debtInText([debt], x)
              ? { ...x, debt: { id: debt.id, interest: 0 }, by: { source: 'rule', id: 14, rule: 'principal → Debt by its contract number' } }
              : x,
          ),
        )
      },
    },
    /** What can be done on the pages of one debt. */
    actionsOf: (id: number) => ({
      async onSave(fields: DebtFields) {
        await answer()
        change(id, fields)
      },
      onClosed: (closed: boolean) => undoable(() => change(id, { closed: closed ? TODAY : undefined })),
      onDelete: () =>
        undoable(() => {
          setSaved(saved.filter((d) => d.id !== id))
          payments.setTransactions((list) => list.map((x) => (x.debt?.id === id ? { ...x, debt: undefined, by: undefined } : x)))
        }),
      async onSaveInstalment(fields: InstalmentFields, old?: Instalment) {
        await answer()
        const rows = schedules[id] ?? []
        const added = { ...fields, id: Math.max(0, ...rows.map((row) => row.id)) + 1 }
        setRows(id, old ? rows.map((row) => (row.id === old.id ? { ...row, ...fields } : row)) : [...rows, added])
      },
      onDeleteInstalment: (old: Instalment) =>
        undoable(() => {
          const rows = schedules[id].filter((row) => row.id !== old.id)
          setRows(id, rows)
        }),
      onClearSchedule: () => undoable(() => setRows(id, [])),
    }),
    async onReadSchedule(source: Source, settings?: ScheduleSettings): Promise<ScheduleReading> {
      await soon()
      const text = typeof source === 'string' ? source : await source.text()
      if (!/\d\d.*\n/.test(text)) {
        throw new Error('There are no payments in this file. Save the schedule as CSV and try again, or copy it from the page of the lender.')
      }
      return { fileName: typeof source === 'string' ? '' : source.name, ...readSchedule(text, settings) }
    },
    async onSaveSchedule(id: number, { lines, terms }: ScheduleReading) {
      await answer()
      const rows = lines
        .filter((line) => line.status === 'good')
        .map(({ date = '', principal = 0, interest = 0, fee = 0 }, i) => ({ id: i + 1, date, principal, interest, fee }))
      setRows(id, rows)
      const before = new Date(Date.parse(rows[0].date) - 864e5).toISOString().slice(0, 10)
      if (terms) change(id, { balance: terms.balance, rate: terms.rate, payment: terms.payment, day: terms.day, asOf: before })
    },
    /** Says that a payment pays a debt back, or that it does not. */
    paymentActions: {
      onDebt: ({ id }: Transaction, debt: DebtLink) => payments.put((list) => link(list, id, debt, { source: 'manual' })),
      onNotDebt: ({ id }: Transaction) => payments.put((list) => link(list, id)),
    },
  }
}

const WORDS: [ScheduleRole, RegExp][] = [
  ['date', /date|datums|дата/i],
  ['principal', /principal|pamatsumma|основн/i],
  ['interest', /interest|procenti|процент/i],
  ['fee', /fee|komisija|комисси/i],
  ['left', /balance|left|atlikums|остаток/i],
  ['total', /payment|total|kopā|итого/i],
]

function guess(text: string): ScheduleSettings {
  const count = (s: string) => text.split(s).length
  const separator = SEPARATORS.reduce((best, s) => (count(s) > count(best) ? s : best))
  const cells = splitCells(text, separator)
  const dates = DATE_FORMATS.find((f) => cells.some((row) => row.some((cell) => readDate(cell, f)))) ?? 'DD.MM.YYYY'
  const first = Math.max(0, cells.findIndex((row) => row.some((cell) => readDate(cell, dates))))
  const names = cells[first - 1] ?? []
  const columns = cells[first].map((_, i): ScheduleRole => WORDS.find(([, words]) => words.test(names[i] ?? ''))?.[0] ?? 'ignore')
  return { separator, firstLine: first + 1, decimal: ',', dates, columns }
}

type Good = Required<Pick<ScheduleLine, 'line' | 'status' | 'date' | 'principal' | 'interest' | 'fee'>> & { left?: number }

/** What the lines of a schedule mean with these settings. */
export function readSchedule(text: string, chosen?: ScheduleSettings): Omit<ScheduleReading, 'fileName'> {
  const settings = { ...(chosen ?? guess(text)) }
  const cells = splitCells(text, settings.separator)
  const width = Math.max(...cells.map((row) => row.length))
  settings.columns = Array.from({ length: width }, (_, i) => settings.columns[i] ?? 'ignore')
  const at = (role: ScheduleRole) => settings.columns.indexOf(role)

  function read(row: string[], line: number): ScheduleLine {
    const wrong = (column: number, problem: string): ScheduleLine => ({ line, status: 'problem', column, problem })
    const date = readDate(row[at('date')] ?? '', settings.dates)
    if (!date) return wrong(at('date'), `“${row[at('date')] ?? ''}” is not a date.`)
    const amounts: Partial<Record<ScheduleRole, number>> = {}
    for (const role of ['left', 'principal', 'interest', 'fee', 'total'] as const) {
      const cell = row[at(role)]
      if (!cell) continue
      const amount = readAmount(cell, settings.decimal)
      if (amount === undefined) return wrong(at(role), `“${cell}” is not an amount.`)
      amounts[role] = amount
    }
    const { left, interest = 0, fee = 0, total } = amounts
    const principal = amounts.principal ?? (total === undefined ? 0 : total - interest - fee)
    return { line, status: 'good', date, principal, interest, fee, left }
  }
  const lines = at('date') < 0 ? [] : cells.slice(settings.firstLine - 1).map((row, i) => read(row, settings.firstLine + i))

  const good = lines.filter((line): line is Good => line.status === 'good')
  const [first, second] = good
  // Some lenders write what is left before the payment, others what is left after it.
  if (first?.left !== undefined && first.left - first.principal === second?.left) {
    for (const line of good) line.left! -= line.principal
  }
  const balance = first ? (first.left ?? good.slice(1).reduce((sum, l) => sum + l.principal, 0)) + first.principal : 0
  const terms = balance > 0 && {
    balance,
    rate: Math.round((first.interest * 120_000) / balance),
    payment: first.principal + first.interest,
    day: Number(first.date.slice(8, 10)),
    last: good.at(-1)!.date,
  }
  return { settings, cells: cells.slice(0, 30), lines, terms: terms || undefined }
}
