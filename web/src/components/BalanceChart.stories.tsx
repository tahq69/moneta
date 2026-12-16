import { useState } from 'react'
import { expect, fireEvent } from 'storybook/test'

import { debtPayments, debts, debtViews, pastOf, payoff, simulate, somePayoff } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { BalanceChart, type ChartArea } from '@/components/BalanceChart'
import { DebtYears } from '@/components/DebtYears'
import { TogglePill } from '@/components/TogglePill'
import { type Course, type Debt, debtColor, sumOf, yearsOf } from '@/lib/debts'

const open = debtViews.filter((d) => !d.closed)
const past = pastOf(debts.filter((d) => !d.closed), debtPayments, '2026-04', '2026-11')

/** Everything the chart needs, from what was and from a plan. */
function chartOf(course: Course, baseline = somePayoff.baseline, list: Debt[] = open, before = past) {
  const longer = course.months.length > baseline.months.length ? course : baseline
  const months = [...before, ...longer.months].map((m) => m.month)
  const along = [...before, ...course.months]
  return {
    months,
    now: before.length - 1,
    start: course.free ? months.indexOf(course.free) : months.length - 1,
    areas: list
      .toSorted((a, b) => b.left - a.left)
      .map(({ id, name }): ChartArea => ({ id, name, color: debtColor(id), values: along.map(({ left }) => left[id] ?? 0) })),
    other: { name: 'Only the usual payments', values: [...before, ...baseline.months].map(({ left }) => sumOf(left)) },
    children: <DebtYears years={yearsOf(course.months, baseline.months)} other="Without the plan" />,
  }
}

const meta = preview.meta({
  title: 'Blocks/BalanceChart',
  component: BalanceChart,
  parameters: { docs: { story: { inline: false, height: '520px' } } },
  args: { label: 'How your debts go down', name: 'With your plan', ...chartOf(somePayoff.plan) },
  render: (args) => (
    <div className="max-w-md pt-4">
      <BalanceChart {...args} />
    </div>
  ),
})

/** The amounts are about the month in which all is paid, until another one is pointed at. */
export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** The mouse, a finger or the arrow keys choose a month. */
export const AnotherMonth = meta.story({
  play: async ({ canvas }) => {
    const months = canvas.getByRole('slider', { name: 'How your debts go down' })
    await fireEvent.change(months, { target: { value: 7 } })
    await canvas.findByText('November 2026')
    await expect(months.getAttribute('aria-valuetext')).toMatch(/^November 2026, With your plan: €10,572\.08/)
  },
})

const [car] = open
/** One debt needs no list of names. */
export const OneDebt = meta.story({
  args: {
    ...chartOf(
      simulate([car], '2026-12', { strategy: 'rate', extra: 100_00 }),
      simulate([car], '2026-12'),
      [car],
      pastOf([debts[0]], debtPayments, '2026-04', '2026-11'),
    ),
    other: undefined,
  },
})

/** Every edge runs to its new place when the plan changes. */
export const AnotherPlan = meta.story({
  render: function Render(args) {
    const [extra, setExtra] = useState(150_00)
    const { plan, baseline } = payoff(open, '2026-12', { strategy: 'rate', extra })
    return (
      <div className="flex max-w-md flex-col gap-6">
        <div role="group" aria-label="On top each month" className="flex gap-2">
          {[0, 150_00, 600_00].map((cents) => (
            <TogglePill key={cents} pressed={extra === cents} onClick={() => setExtra(cents)}>
              €{cents / 100}
            </TogglePill>
          ))}
        </div>
        <BalanceChart {...args} {...chartOf(plan, baseline)} />
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '€600' }))
    await expect(canvas.getByRole('slider').getAttribute('aria-valuetext')).toMatch(/^\w+ 2027, /)
  },
})

/** For those who like numbers, and for screen readers. */
export const AsTable = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show as a table' }))
    await expect(canvas.getByRole('row', { name: /^2028/ })).toBeVisible()
  },
})

const endless = { ...open[2], left: 5400_00, rate: 2400, payment: 100_00 }
const growing = simulate([endless], '2026-12')
/** The payments do not cover the interest. */
export const ItGrows = meta.story({
  args: chartOf(growing, growing, [endless], [{ month: '2026-11', left: { 3: 5400_00 }, paid: 0, interest: 0 }]),
})
