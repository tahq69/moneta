// One invented month, the same for every design direction. All totals come from the transactions.

export const TODAY = 18
export const DAYS = 31

export type Transaction = { id: number; day: number; name: string; category: string | null; cents: number }

const row = (day: number, name: string, category: string | null, cents: number) => ({ day, name, category, cents })

export const TRANSACTIONS: Transaction[] = [
  row(1, 'Flat rent', 'Home', -45000),
  row(1, 'Example Market', 'Groceries', -6240),
  row(2, 'Demo Fuel', 'Transport', -5820),
  row(3, 'Sample Electricity', 'Home', -8430),
  row(4, 'Example Market', 'Groceries', -4715),
  row(5, 'Salary, Example Ltd', 'Income', 149000),
  row(5, 'Kitchen loan', 'Loans', -16500),
  row(6, 'Demo Telecom', 'Home', -3290),
  row(7, 'Example Market', 'Groceries', -9160),
  row(7, 'Placeholder Pizza', 'Going out', -3450),
  row(8, 'Swimming class', 'Children', -6000),
  row(9, 'Demo Fuel', 'Transport', -6475),
  row(10, 'Salary, Sample School', 'Income', 156000),
  row(10, 'Car loan', 'Loans', -25000),
  row(10, 'Summer holiday', 'Savings', -20000),
  row(11, 'Example Market', 'Groceries', -7825),
  row(12, 'Sample Pharmacy', 'Health', -2380),
  row(13, 'School lunches', 'Children', -4800),
  row(14, 'Demo Cinema', 'Going out', -2900),
  row(14, 'Placeholder Cafe', null, -1180),
  row(15, 'Example Market', 'Groceries', -6990),
  row(16, 'Bus tickets', 'Transport', -3000),
  row(17, 'Child benefit', 'Income', 7000),
  row(17, 'Sample Dentist', 'Health', -6500),
  row(18, 'Demo Online Shop', null, -4235),
  row(18, 'Example Market', 'Groceries', -3860),
].map((t, id) => ({ ...t, id }))

/** Known or expected, not booked yet. */
export const PLANNED = [
  { day: 20, name: 'Car insurance', cents: -4600 },
  { day: 21, name: 'Groceries, about', cents: -8000 },
  { day: 24, name: 'Kindergarten', cents: -11000 },
  { day: 27, name: 'Water and heating', cents: -13840 },
  { day: 28, name: 'Groceries, about', cents: -8000 },
]

export const LOANS = [
  { name: 'Car loan', total: 1175000, left: 423000, monthly: 25000, ends: 'August 2027', months: 17 },
  { name: 'Kitchen loan', total: 975000, left: 759000, monthly: 16500, ends: 'January 2030', months: 46 },
]

export const GOAL = { name: 'Summer holiday', target: 150000, saved: 80000, monthly: 20000, ready: 'July 2026', months: 4 }

const sum = (rows: { cents: number }[]) => rows.reduce((total, r) => total + r.cents, 0)

export const START = 175960
export const INCOME = sum(TRANSACTIONS.filter((t) => t.cents > 0))
export const SPENT = -sum(TRANSACTIONS.filter((t) => t.cents < 0))
export const STILL_TO_COME = -sum(PLANNED)
/** What is left of this month's income after the bills still to come. */
export const FREE = INCOME - SPENT - STILL_TO_COME
export const OWED = LOANS.reduce((total, loan) => total + loan.left, 0)

/** Money on the accounts at the end of a day; after today it includes the planned payments. */
export const balanceAfter = (day: number) =>
  START + sum(TRANSACTIONS.filter((t) => t.day <= day)) + sum(PLANNED.filter((p) => p.day <= day))

export const BALANCE = balanceAfter(TODAY)

/** Spending by category, largest first. `null` is what has no category yet. */
export function categoriesOf(rows: Transaction[]) {
  const spending = rows.filter((t) => t.cents < 0)
  return [...new Set(spending.map((t) => t.category))]
    .map((name) => {
      const own = spending.filter((t) => t.category === name)
      return { name, cents: -sum(own), rows: own }
    })
    .sort((a, b) => b.cents - a.cents)
}

/** Whole months until a loan is gone. The sample loans have no interest. */
export const monthsLeft = (left: number, monthly: number) => Math.ceil(left / monthly)
