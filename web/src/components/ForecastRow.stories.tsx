import { expect, fn } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { ForecastRow } from '@/components/ForecastRow'
import { viewCategories } from '@/lib/categories'
import type { ForecastEvent } from '@/lib/forecast'

const event: ForecastEvent = {
  key: '4-2026-11-24',
  series: 4,
  name: 'Internet',
  kind: 'out',
  category: category('Internet'),
  account: 1,
  date: '2026-11-24',
  amount: 19_99,
  about: false,
}

const meta = preview.meta({
  title: 'Components/ForecastRow',
  component: ForecastRow,
  args: { event, today: '2026-11-18', categories: viewCategories(categories, 'en'), debts: debtViews, onOpen: fn() },
  render: (args) => (
    <div className="max-w-xl">
      <ForecastRow {...args} />
    </div>
  ),
})

export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Internet 24 Nov, in 6 days/ }))
    await expect(args.onOpen).toHaveBeenCalled()
  },
})

/** In a list of several accounts: which one, and what is there after it. */
export const WithWhatIsLeft = meta.story({ args: { account: 'Anna Swedbank Checking', left: 1220_56 } })
export const NotEnough = meta.story({
  args: { account: 'Anna Swedbank Checking', left: -84_20 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('-€84.20 left')).toHaveClass('text-negative')
  },
})

export const Payday = meta.story({
  args: {
    event: {
      ...event,
      name: 'Salary of Anna',
      kind: 'in',
      category: category('Salary'),
      date: '2026-12-03',
      amount: 1480_00,
      payday: true,
    },
  },
})

/** It should have come already. In the sums it is today. */
export const Late = meta.story({ args: { event: { ...event, date: '2026-11-18', late: '2026-11-14' } } })

/** Another amount each time. */
export const About = meta.story({
  args: { event: { ...event, name: 'Electricity', category: category('Utilities'), amount: 58_00, about: true } },
})
export const OfADebt = meta.story({
  args: { event: { ...event, series: undefined, debt: debtViews[0].id, name: debtViews[0].name, category: undefined, amount: 100_00 } },
})
export const ToOwnAccount = meta.story({
  args: { event: { ...event, name: 'To savings for the car', kind: 'move', category: undefined, to: 2, amount: 100_00 } },
})
export const OnPhone = meta.story({
  args: {
    event: { ...event, name: 'Electricity for the summer house', amount: 158_00, about: true },
    account: 'Anna Swedbank Checking',
    left: 1220_56,
  },
  globals: { viewport: { value: 'phone' } },
})
