import type {
  Course,
  Debt,
  DebtFields,
  DebtMonth,
  Instalment,
  InstalmentFields,
  Once,
  Payoff,
  Plan,
  Strategy,
} from '@/lib/debts'
import { monthlyInterest, STRATEGIES, sumOf, totalOf } from '@/lib/debts'
import { moveMonth, type Transaction } from '@/lib/transactions'

// Invented debts of the family in fakeHousehold.ts, their payments, and a small calculation of the plan that
// stands in for the one of the server (docs/spec.md §7.5).

export const TODAY = '2026-11-30'
/** The day the plan was saved and the balances are from. */
export const START = '2026-04-30'

export type FakeDebt = DebtFields & { id: number; closed?: string }

const debt = (id: number, fields: Omit<FakeDebt, 'id' | 'asOf'> & { asOf?: string }): FakeDebt => ({ id, asOf: START, ...fields })

export const debts: FakeDebt[] = [
  debt(1, { name: 'Car leasing', kind: 'leasing', lender: 'Harbour Leasing', reference: 'CL-20871', original: 14_500_00, balance: 7400_00, rate: 590, payment: 212_00, day: 15 }),
  debt(2, { name: 'Kitchen', kind: 'loan', lender: 'Northern Credit', reference: 'NC-5518', original: 4000_00, balance: 2980_00, rate: 1290, payment: 118_00, day: 5 }),
  debt(3, { name: 'Credit card', kind: 'card', lender: 'Harbour Bank', reference: '', balance: 2000_00, rate: 1990, payment: 45_00, day: 20 }),
  debt(4, { name: 'Washing machine', kind: 'personal', lender: 'Vera', reference: '', original: 2400_00, balance: 2200_00, rate: 0, payment: 100_00, day: 1 }),
  debt(5, { name: 'Phones', kind: 'other', lender: 'Northern Mobile', reference: 'P-118', original: 960_00, balance: 0, rate: 0, payment: 40_00, day: 12, asOf: '2026-03-31', closed: '2026-03-12' }),
]

/** The payment is not even the interest: the debt grows. */
export const endlessDebts: FakeDebt[] = [
  debt(1, { name: 'Credit card', kind: 'card', lender: 'Harbour Bank', reference: '', balance: 5400_00, rate: 2400, payment: 100_00, day: 20, asOf: TODAY }),
]

/** A mortgage beside small debts: many years, and one of them much larger than the others. */
export const mortgageDebts: FakeDebt[] = [
  debt(6, { name: 'Our home', kind: 'mortgage', lender: 'Harbour Bank', reference: 'M-77120', original: 82_000_00, balance: 71_250_00, rate: 410, payment: 452_00, day: 10, asOf: TODAY }),
  ...debts.slice(0, 3).map((d) => ({ ...d, asOf: TODAY })),
]

export const plan: Plan = { strategy: 'rate', extra: 150_00 }

// ---- Payments since the plan was saved ----

type Row = [day: string, account: number, who: string, description: string, euros: number, debt: number, part: 'principal' | 'interest' | 'both', rule?: number]

const NAMES = ['May', 'June', 'July', 'August', 'September', 'October', 'November']
const RULES: Record<number, string> = {
  13: 'Harbour Leasing → Car leasing',
  14: 'principal → Debt by its contract number',
  15: 'interest → Debt by its contract number, interest',
}

function pay() {
  const left = new Map(debts.map((d) => [d.id, d.balance]))
  const payments: Transaction[] = []
  for (const [i, name] of NAMES.entries()) {
    const month = `2026-${String(i + 5).padStart(2, '0')}`
    const interestOf = new Map(debts.map((d) => [d.id, monthlyInterest({ ...d, left: left.get(d.id)! })]))
    const rows: Row[] = [
      ['01', 1, 'Vera', 'Thank you for the washing machine', 100_00, 4, 'principal'],
      ['05', 1, 'Northern Credit', 'Loan NC-5518, principal', 118_00 - interestOf.get(2)!, 2, 'principal', 14],
      ['05', 1, 'Northern Credit', 'Loan NC-5518, interest', interestOf.get(2)!, 2, 'interest', 15],
      // In August it came two weeks late.
      [name === 'August' ? '29' : '16', 4, 'Harbour Leasing', `Agreement CL-20871, ${name}`, 212_00, 1, 'both', 13],
      ['20', 4, 'Harbour Bank', 'Repayment of the credit card', 195_00, 3, 'both'],
      ...(name === 'September' ? [['24', 4, 'Harbour Bank', 'Once more, from the tax refund', 240_00, 3, 'principal'] as Row] : []),
    ]
    for (const [day, account, who, description, amount, id, part, rule] of rows) {
      const interest = part === 'principal' ? 0 : part === 'interest' ? amount : interestOf.get(id)!
      left.set(id, left.get(id)! - amount + interest)
      payments.push({
        id: 301 + payments.length,
        account,
        date: `${month}-${day}`,
        who,
        description,
        amount: -amount,
        debt: { id, interest },
        by: rule ? { source: 'rule', id: rule, rule: RULES[rule] } : { source: 'manual' },
        file: 'statement-november.csv',
      })
    }
  }
  return payments
}

export const debtPayments = pay()
const isRecent = ({ date }: Transaction) => date >= '2026-10'

/** Those of the months that the list of payments has, and one of a loan that Moneta does not know. */
export const recentDebtPayments: Transaction[] = [
  ...debtPayments.filter(isRecent),
  { id: 399, account: 4, date: '2026-11-13', who: 'Quick Loan Ltd', description: 'Contract QL-9032, principal', amount: -58_00, file: 'statement-november.csv' },
]
export const olderDebtPayments = debtPayments.filter((x) => !isRecent(x))

// ---- What is left, and the plan ----

type Open = Pick<FakeDebt, 'id' | 'rate' | 'payment'> & { left: number }

const LIMIT = 600 // months: longer than that is "never"

/** Month by month, what the debts cost and what is left. Without a plan only the usual payments are made. */
export function simulate(debts: Open[], start: string, plan?: Plan, once?: Once): Course {
  const left = new Map(debts.map((d) => [d.id, d.left]))
  const usual = debts.reduce((sum, d) => sum + d.payment, 0)
  const months: DebtMonth[] = []
  const by: Record<number, number> = {}
  let total = 0
  let month = start
  const open = () => debts.filter((d) => left.get(d.id)! > 0)
  while (open().length && months.length < LIMIT) {
    let interest = 0
    let paid = 0
    for (const d of open()) {
      const cost = monthlyInterest({ ...d, left: left.get(d.id)! })
      interest += cost
      by[d.id] = (by[d.id] ?? 0) + cost
      left.set(d.id, left.get(d.id)! + cost)
    }
    const give = (id: number, amount: number) => {
      const part = Math.min(amount, left.get(id)!)
      left.set(id, left.get(id)! - part)
      paid += part
      return amount - part
    }
    for (const d of open()) give(d.id, d.payment)
    // With "rate" and "size" the payment of a debt that is gone helps the next one.
    let more = plan ? (plan.strategy === 'one' ? plan.extra : usual + plan.extra - paid) : 0
    if (once?.month === month) more += once.amount
    const order = open().toSorted((a, b) =>
      plan?.strategy === 'size'
        ? left.get(a.id)! - left.get(b.id)!
        : plan?.strategy === 'one' && plan.debt === a.id
          ? -1
          : plan?.strategy === 'one' && plan.debt === b.id
            ? 1
            : b.rate - a.rate,
    )
    const extra: Record<number, number> = {}
    for (const d of order) {
      const rest = give(d.id, more)
      if (rest < more) extra[d.id] = more - rest
      more = rest
    }
    total += interest
    months.push({ month, left: Object.fromEntries(left), paid, interest, ...(Object.keys(extra).length > 0 && { extra }) })
    month = moveMonth(month, 1)
  }
  const ends = !open().length
  return {
    free: ends ? (months.at(-1)?.month ?? moveMonth(start, -1)) : undefined,
    interest: total,
    interestBy: by,
    months: ends ? months : months.slice(0, 120),
  }
}

export function payoff(debts: Open[], start: string, plan: Plan, once?: Once) {
  const courseOf = (strategy: Strategy) =>
    simulate(debts, start, { strategy, extra: plan.extra, debt: plan.debt ?? debts.toSorted((a, b) => b.rate - a.rate)[0]?.id }, once)
  const strategies = Object.fromEntries(STRATEGIES.map((s) => [s, courseOf(s)])) as Record<Strategy, Course>
  return { plan: strategies[plan.strategy], baseline: simulate(debts, start), strategies }
}

// ---- The schedule of the lender ----

/** Equal payments until the debt is gone. */
export function instalments(debt: DebtFields, first: string): InstalmentFields[] {
  const rows: InstalmentFields[] = []
  let left = debt.balance
  let month = first
  while (left > 0 && rows.length < 400) {
    const interest = monthlyInterest({ ...debt, left })
    const principal = Math.min(left, debt.payment - interest)
    rows.push({ date: `${month}-${String(debt.day).padStart(2, '0')}`, principal, interest, fee: 0 })
    left -= principal
    month = moveMonth(month, 1)
  }
  return rows
}

const dayOf = (date: string) => Date.parse(date) / 864e5
export const SOON = 5 // days that a payment may take

/** Says which instalments are paid: each one takes the payments of its month. */
export function schedule(rows: (InstalmentFields & { id: number })[], balance: number, payments: Transaction[], today = TODAY): Instalment[] {
  let left = balance
  let next = false
  return rows.toSorted((a, b) => a.date.localeCompare(b.date)).map((row) => {
    left = Math.max(0, left - row.principal)
    const own = payments.filter((x) => x.date.slice(0, 7) === row.date.slice(0, 7))
    const amount = -own.reduce((sum, x) => sum + x.amount, 0)
    const date = own.map((x) => x.date).sort().at(-1)
    const paid = date ? { date, amount } : undefined
    const base = { ...row, left, paid }
    if (paid) {
      const state = amount < totalOf(row) ? 'part' : dayOf(paid.date) - dayOf(row.date) > SOON ? 'late' : 'done'
      return { ...base, state }
    }
    if (row.date <= today) return { ...base, state: 'missing' }
    if (next) return { ...base, state: 'later' }
    next = true
    return { ...base, state: 'next' }
  })
}

const euros = (cents: number) => (cents / 100).toFixed(2).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ')

/** The schedule of the car as a lender gives it: as text copied from a page, with one line that is damaged. */
export function scheduleText(separator = '\t', damaged = false) {
  let left = debts[0].balance
  const lines = instalments(debts[0], '2026-05').map(({ date, principal, interest }, i) => {
    const day = date.split('-').reverse().join('.')
    const line = [damaged && i === 3 ? '15 aug' : day, euros(left), euros(principal), euros(interest), euros(principal + interest)].join(separator)
    left -= principal
    return line
  })
  return [['Due date', 'Balance', 'Principal', 'Interest', 'Payment'].join(separator), ...lines].join('\n')
}
export const scheduleFile = new File([scheduleText(';')], 'schedule-CL-20871.csv', { type: 'text/csv' })

/** What is owed in all debts at the end of each month from the first to the last, from what was paid. */
export function pastOf(debts: FakeDebt[], payments: Transaction[], first: string, last: string): DebtMonth[] {
  const months: DebtMonth[] = []
  for (let month = first; month <= last; month = moveMonth(month, 1)) {
    const own = payments.filter((x) => x.date.slice(0, 7) === month && debts.some((d) => d.id === x.debt!.id))
    const left = Object.fromEntries(debts.map((d) => [d.id, leftOf(d, payments.filter((x) => x.date.slice(0, 7) <= month))]))
    const sum = (amount: (x: Transaction) => number) => own.reduce((all, x) => all + amount(x), 0)
    months.push({ month, left, paid: sum((x) => -x.amount), interest: sum((x) => x.debt!.interest) })
  }
  return months
}

export const leftOf = (debt: FakeDebt, payments: Transaction[]) =>
  Math.max(
    0,
    payments
      .filter((x) => x.debt?.id === debt.id && x.date > debt.asOf)
      .reduce((left, x) => left + x.amount + x.debt!.interest, debt.balance),
  )

export const totalLeft = (month?: DebtMonth) => (month ? sumOf(month.left) : 0)

const interestOf = (payments: Transaction[]) => payments.reduce((sum, x) => sum + x.debt!.interest, 0)
const ahead = payoff(debts.filter((d) => !d.closed).map((d) => ({ ...d, left: leftOf(d, debtPayments) })), '2026-12', plan)

/** The debts as the pages see them, for stories of their parts. */
export const debtViews: Debt[] = debts.map((d) => {
  const own = debtPayments.filter((x) => x.debt!.id === d.id)
  const interest = { year: interestOf(own), total: interestOf(own) }
  if (d.closed) return { ...d, left: 0, interest }
  return {
    ...d,
    left: leftOf(d, debtPayments),
    interest,
    next: { date: `2026-12-${String(d.day).padStart(2, '0')}`, amount: d.payment },
    free: ahead.plan.months.find((m) => !m.left[d.id])?.month,
  }
})
/** What the plan does with them. */
export const somePayoff: Payoff = ahead
