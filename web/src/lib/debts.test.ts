import type { TFunction } from 'i18next'

import {
  aheadOf,
  type DebtMonth,
  debtInText,
  isEndless,
  missingScheduleRoles,
  monthlyInterest,
  monthsBetween,
  paidShare,
  partOf,
  planSteps,
  savedBy,
  scheduleMonths,
  timeName,
  yearsOf,
} from './debts'

const payment = (amount: number, interest?: number) => ({ amount, debt: interest === undefined ? undefined : { id: 1, interest } })
const month = (name: string, left: number, paid = 0, interest = 0): DebtMonth => ({ month: name, left: { 1: left }, paid, interest })

it('partOf says what is in a payment', () => {
  expect(partOf(payment(-100_00))).toBe('principal')
  expect(partOf(payment(-100_00, 0))).toBe('principal')
  expect(partOf(payment(-100_00, 30_00))).toBe('both')
  expect(partOf(payment(-100_00, 100_00))).toBe('interest')
})

it('monthlyInterest is a twelfth of the year, in whole cents', () => {
  expect(monthlyInterest({ left: 1000_00, rate: 1200 })).toBe(10_00)
  expect(monthlyInterest({ left: 333_33, rate: 1290 })).toBe(3_58)
  expect(monthlyInterest({ left: 1000_00, rate: 0 })).toBe(0)
})

it('isEndless knows a payment that is not more than the interest', () => {
  expect(isEndless({ left: 1000_00, rate: 1200, payment: 10_00 })).toBe(true)
  expect(isEndless({ left: 1000_00, rate: 1200, payment: 10_01 })).toBe(false)
  expect(isEndless({ left: 0, rate: 1200, payment: 0 })).toBe(false)
})

it('debtInText finds the contract number anywhere in a payment', () => {
  const debts = [{ id: 1, reference: '' }, { id: 2, reference: 'NC-5518' }]
  const x = { id: 1, account: 1, date: '2026-11-05', amount: -1 }
  expect(debtInText(debts, { ...x, description: 'Loan nc-5518, principal' })?.id).toBe(2)
  expect(debtInText(debts, { ...x, reference: 'NC-5518' })?.id).toBe(2)
  expect(debtInText(debts, { ...x, description: 'Loan' })).toBeUndefined()
})

describe('paidShare', () => {
  it('is 100% only when nothing is left', () => {
    expect(paidShare({ original: 1000_00, left: 250_00 })).toBe(75)
    expect(paidShare({ original: 1000_00, left: 1 })).toBe(99)
    expect(paidShare({ original: 1000_00, left: 0 })).toBe(100)
  })

  it('is never below nothing, and unknown without the amount that was borrowed', () => {
    expect(paidShare({ original: 1000_00, left: 1200_00 })).toBe(0)
    expect(paidShare({ left: 1200_00 })).toBeUndefined()
  })
})

describe('savedBy', () => {
  it('compares the months and the interest', () => {
    expect(monthsBetween('2026-11', '2027-02')).toBe(3)
    expect(savedBy({ free: '2028-05', interest: 500 }, { free: '2029-07', interest: 800 })).toEqual({ months: 14, interest: 300 })
  })

  it('cannot compare with what never ends', () => {
    expect(savedBy({ free: '2028-05', interest: 500 }, { interest: 800 })).toBeUndefined()
  })
})

it('timeName uses years when there are many months', () => {
  const t = ((key: string, { count }: { count: number }) => `${count} ${key}`) as unknown as TFunction
  expect(timeName(14, t)).toBe('14 debts.months')
  expect(timeName(24, t)).toBe('2 debts.years')
  expect(timeName(124, t)).toBe('10 debts.years 4 debts.months')
})

it('aheadOf looks at the last month and is quiet about next to nothing', () => {
  const months = (actual: number) => [{ month: '2026-11', planned: 1000_00, actual }]
  expect(aheadOf({ months: months(900_00) })).toBe(100_00)
  expect(aheadOf({ months: months(1100_00) })).toBe(-100_00)
  expect(aheadOf({ months: months(996_00) })).toBe(0)
  expect(aheadOf({ months: [] })).toBe(0)
})

it('yearsOf adds up the months of each year, and keeps the years of the longer way', () => {
  const plan = [month('2026-11', 200, 100, 10), month('2026-12', 110, 100, 10), month('2027-01', 0, 115, 5)]
  const other = [month('2026-12', 150), month('2027-12', 80), month('2028-03', 0)]
  expect(yearsOf(plan, other)).toEqual([
    { year: '2026', paid: 200, interest: 20, left: 110, other: 150 },
    { year: '2027', paid: 115, interest: 5, left: 0, other: 80 },
    { year: '2028', paid: 0, interest: 0, left: 0, other: 0 },
  ])
})

it('scheduleMonths leaves the debt as it is in a month without an instalment', () => {
  const row = (date: string, principal: number, left: number) => ({ date, principal, interest: 5, fee: 1, left })
  const rows = [row('2026-11-15', 100, 200), row('2027-01-15', 200, 0)]
  expect(scheduleMonths(rows, ['2026-10', '2026-11', '2026-12', '2027-01'], 1)).toEqual([
    month('2026-10', 300),
    month('2026-11', 200, 106, 5),
    month('2026-12', 200),
    month('2027-01', 0, 206, 5),
  ])
  expect(scheduleMonths([], ['2026-10'], 1)).toBeUndefined()
})

it('missingScheduleRoles asks for a date and for what the debt gets', () => {
  expect(missingScheduleRoles(['ignore', 'interest'])).toEqual(['date', 'principal'])
  expect(missingScheduleRoles(['date', 'left'])).toEqual([])
  expect(missingScheduleRoles(['date', 'total'])).toEqual(['principal'])
  expect(missingScheduleRoles(['date', 'total', 'interest'])).toEqual([])
})

describe('planSteps', () => {
  const two = [
    { id: 1, left: 300_00 },
    { id: 2, left: 1000_00 },
  ]
  const at = (name: string, left: Record<number, number>, paid: number, extra?: Record<number, number>): DebtMonth => ({
    month: name,
    left,
    paid,
    interest: 0,
    ...(extra && { extra }),
  })
  // Only the usual payments: both end later and cost more.
  const baseline = { free: '2027-09', interest: 90_00, interestBy: { 1: 20_00, 2: 70_00 }, months: [at('2027-01', { 1: 200_00, 2: 950_00 }, 150_00)] }

  it('says what to pay, where the money of a finished debt goes, what each costs and saves, and the end', () => {
    const course = {
      free: '2027-04',
      interest: 50_00,
      interestBy: { 1: 10_00, 2: 40_00 },
      months: [
        at('2027-01', { 1: 150_00, 2: 900_00 }, 250_00, { 1: 100_00 }),
        at('2027-02', { 1: 0, 2: 800_00 }, 250_00, { 1: 100_00, 2: 50_00 }),
        at('2027-03', { 1: 0, 2: 550_00 }, 250_00, { 2: 150_00 }),
        at('2027-04', { 1: 0, 2: 0 }, 250_00, { 2: 150_00 }),
      ],
    }
    const { steps, varies } = planSteps(course, baseline, two)
    expect(steps).toEqual([
      { kind: 'start', month: '2027-01', onTop: { to: 1, amount: 100_00 } },
      {
        kind: 'done',
        month: '2027-02',
        debt: 1,
        cost: { interest: 10_00, saved: 10_00 },
        then: { kind: 'more', to: 2, amount: 150_00, before: 100_00, freed: 50_00 },
      },
      { kind: 'free', month: '2027-04', last: { debt: 2, cost: { interest: 40_00, saved: 30_00 } }, total: { interest: 50_00, saved: 40_00 } },
    ])
    expect(varies).toBe(false)
  })

  it('one debt and nothing on top: what to pay, and the end with nothing saved', () => {
    const course = { free: '2027-02', interest: 2_00, interestBy: { 1: 2_00 }, months: [at('2027-01', { 1: 150_00 }, 151_00), at('2027-02', { 1: 0 }, 151_00)] }
    expect(planSteps(course, course, [{ id: 1, left: 300_00 }]).steps).toEqual([
      { kind: 'start', month: '2027-01', onTop: { to: undefined, amount: 0 } },
      { kind: 'free', month: '2027-02', total: { interest: 2_00, saved: 0 } },
    ])
  })

  it('nothing on top: the money of a finished debt goes to the next one', () => {
    const course = {
      free: '2027-03',
      interest: 0,
      months: [at('2027-01', { 1: 0, 2: 800_00 }, 300_00), at('2027-02', { 1: 0, 2: 550_00 }, 300_00, { 2: 50_00 }), at('2027-03', { 1: 0, 2: 0 }, 300_00, { 2: 50_00 })],
    }
    const done = planSteps(course, baseline, two).steps[1]
    expect(done).toEqual({ kind: 'done', month: '2027-01', debt: 1, then: { kind: 'freed', to: 2, amount: 50_00 } })
  })

  it('the same money moves on, or what a debt freed stays with the family', () => {
    const moves = {
      free: '2027-03',
      interest: 0,
      months: [
        at('2027-01', { 1: 0, 2: 800_00 }, 400_00, { 1: 100_00 }),
        at('2027-02', { 1: 0, 2: 600_00 }, 200_00, { 2: 100_00 }),
        at('2027-03', { 1: 0, 2: 0 }, 200_00, { 2: 100_00 }),
      ],
    }
    expect(planSteps(moves, baseline, two).steps[1]).toMatchObject({ then: { kind: 'moves', to: 2, amount: 100_00 } })
    const kept = { ...moves, months: [at('2027-01', { 1: 0, 2: 800_00 }, 400_00, { 2: 100_00 }), ...moves.months.slice(1)] }
    expect(planSteps(kept, baseline, two).steps[1]).toMatchObject({ then: { kind: 'kept' } })
  })

  it('two in the same month: only the last says where the money goes', () => {
    const three = [...two, { id: 3, left: 5000_00 }]
    const course = {
      interest: 0,
      months: [at('2027-01', { 1: 0, 2: 0, 3: 4000_00 }, 600_00, { 1: 100_00 }), at('2027-02', { 1: 0, 2: 0, 3: 3000_00 }, 600_00, { 3: 500_00 })],
    }
    const [, first, second] = planSteps(course, baseline, three).steps
    expect(first).toEqual({ kind: 'done', month: '2027-01', debt: 1 })
    expect(second).toMatchObject({ debt: 2, then: { kind: 'more', to: 3 } })
  })

  it('saves nothing to compare with when the usual payments never end', () => {
    const never = { interest: 999_00, interestBy: { 1: 999_00 }, months: [at('2027-01', { 1: 310_00 }, 1_00)] }
    const course = { free: '2027-01', interest: 3_00, interestBy: { 1: 3_00 }, months: [at('2027-01', { 1: 0 }, 303_00, { 1: 300_00 })] }
    expect(planSteps(course, never, [{ id: 1, left: 300_00 }]).steps.at(-1)).toEqual({ kind: 'free', month: '2027-01', total: { interest: 3_00 } })
  })

  it('notices a schedule that changes the payment; a course that never ends has no end', () => {
    const course = { interest: 0, months: [at('2027-01', { 1: 290_00 }, 12_00), at('2027-02', { 1: 280_00 }, 11_00), at('2027-03', { 1: 270_00 }, 10_00)] }
    const { steps, varies } = planSteps(course, course, [{ id: 1, left: 300_00 }])
    expect(varies).toBe(true)
    expect(steps.map((s) => s.kind)).toEqual(['start'])
  })

  it('has nothing to say without months', () => {
    const none = { free: '2026-12', interest: 0, months: [] }
    expect(planSteps(none, none, []).steps).toEqual([])
  })
})
