import { expect } from 'storybook/test'

import { debtViews, payoff } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { PlanSteps } from '@/components/PlanSteps'
import type { Course, DebtMonth, Plan } from '@/lib/debts'

const open = debtViews.filter((d) => !d.closed)
const argsOf = (plan: Plan, debts = open) => {
  const { plan: course, baseline } = payoff(debts, '2026-12', plan)
  return { debts, course, baseline }
}

const meta = preview.meta({
  title: 'Components/PlanSteps',
  component: PlanSteps,
  args: argsOf({ strategy: 'rate', extra: 150_00 }),
})

/** What to pay, then where the money of each finished debt goes and what it saves, then the end. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('heading', { name: 'What happens' })).toBeVisible()
    await expect(canvas.getByText('From now on')).toBeVisible()
    await expect(canvas.getByText(/^Each month, pay the usual payments and .* more for/)).toBeVisible()
    await expect(canvas.getAllByText(/^You pay .* in interest on it and save /).length).toBeGreaterThan(0)
    await expect(canvas.getByText(/was the last one: everything is paid back\.$/)).toBeVisible()
    await expect(canvas.getByText(/^In total you pay .* in interest and save /)).toBeVisible()
  },
})
export const OnPhone = Default.extend({ globals: { viewport: { value: 'phone' } } })

/** The smallest first. */
export const SmallestFirst = meta.story({ args: argsOf({ strategy: 'size', extra: 150_00 }) })

/** Nothing on top: what a finished debt frees still goes to the next one. */
export const NothingOnTop = meta.story({
  args: argsOf({ strategy: 'rate', extra: 0 }),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Each month, pay only the usual payments.')).toBeVisible()
  },
})

/** Only one gets more: what the others free stays with the family. */
export const OneThatYouChoose = meta.story({
  args: argsOf({ strategy: 'one', extra: 150_00, debt: open[0].id }),
  play: async ({ canvas }) => {
    await expect(canvas.getAllByText(/a month stay with you\./).length).toBeGreaterThan(0)
  },
})

/** One debt and nothing on top: what to pay, when it ends, and nothing saved. */
export const OneDebtNothingOnTop = meta.story({
  args: argsOf({ strategy: 'rate', extra: 0 }, open.slice(0, 1)),
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Each month, pay only the usual payments.')).toBeVisible()
    await expect(canvas.queryByText(/is paid off/)).not.toBeInTheDocument()
  },
})

const at = (month: string, left: Record<number, number>, paid: number, extra?: Record<number, number>): DebtMonth => ({
  month,
  left,
  paid,
  interest: 0,
  ...(extra && { extra }),
})
const three = [
  { id: 1, name: 'Card', left: 300_00, payment: 50_00 },
  { id: 2, name: 'Phone', left: 400_00, payment: 50_00 },
  { id: 3, name: 'Car', left: 5000_00, payment: 150_00 },
]

/** Two end in the same month: only the second says where the money goes. */
export const TwoInOneMonth = meta.story({
  args: {
    debts: three,
    course: {
      free: '2027-04',
      interest: 160_00,
      interestBy: { 1: 4_00, 2: 6_00, 3: 150_00 },
      months: [
        at('2027-01', { 1: 0, 2: 0, 3: 4900_00 }, 450_00, { 1: 100_00, 2: 50_00 }),
        at('2027-02', { 1: 0, 2: 0, 3: 4500_00 }, 350_00, { 3: 200_00 }),
        at('2027-03', { 1: 0, 2: 0, 3: 2000_00 }, 350_00, { 3: 200_00 }),
        at('2027-04', { 1: 0, 2: 0, 3: 0 }, 350_00, { 3: 200_00 }),
      ],
    },
    baseline: { free: '2029-12', interest: 900_00, interestBy: { 1: 30_00, 2: 40_00, 3: 830_00 }, months: [] },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('“Card” is paid off.')).toBeVisible()
    await expect(canvas.getByText(/^“Phone” is paid off\. From the next month “Car” gets/)).toBeVisible()
  },
})

const flat = [{ id: 1, name: 'Flat', left: 300_00, payment: 112_00 }]
const flatCourse: Course = {
  free: '2027-03',
  interest: 6_00,
  interestBy: { 1: 6_00 },
  months: [at('2027-01', { 1: 200_00 }, 103_00), at('2027-02', { 1: 100_00 }, 102_00), at('2027-03', { 1: 0 }, 101_00)],
}

/** A lender's schedule makes the payment smaller each month. */
export const Schedule = meta.story({
  args: { debts: flat, course: flatCourse, baseline: flatCourse },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/asks a little more or less in some months/)).toBeVisible()
    await expect(canvas.getByText(/^You pay .* in interest\.$/)).toBeVisible()
  },
})

/** Without the plan it would never end: there is no saving to compare with. */
export const NeverWithout = meta.story({
  args: { debts: flat, course: flatCourse, baseline: { interest: 9999_00, interestBy: { 1: 9999_00 }, months: [at('2027-01', { 1: 300_00 }, 3_00)] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/Without the plan it would never be paid off\.$/)).toBeVisible()
  },
})

/** The new amounts are on their way. */
export const Waiting = meta.story({ args: { waiting: true } })

/** Nothing to say about a plan without months. */
export const Empty = meta.story({
  args: { debts: [], course: { free: '2026-11', interest: 0, months: [] }, baseline: { free: '2026-11', interest: 0, months: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole('heading', { name: 'What happens' })).not.toBeInTheDocument()
  },
})
