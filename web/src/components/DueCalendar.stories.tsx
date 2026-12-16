import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { DueCalendar } from '@/components/DueCalendar'
import { MonthPicker } from '@/components/MonthPicker'
import type { Due } from '@/lib/recurring'

const due = (day: number, name: string, state: Due['state'] = 'paid', more: Partial<Due> = {}): Due => ({
  key: name,
  series: 1,
  name,
  kind: 'out',
  date: `2026-11-${String(day).padStart(2, '0')}`,
  amount: 50_00,
  about: false,
  state,
  ...more,
})
const dues = [
  due(2, 'Electricity', 'paid', { category: 1 }),
  due(2, 'Water and heating', 'paid', { category: 1 }),
  due(3, 'Salary of Anna', 'paid', { kind: 'in', category: 3 }),
  due(8, 'Music school', 'late', { category: 6 }),
  due(10, 'Rent', 'paid', { category: 1 }),
  due(18, 'Garden club', 'skipped'),
  due(24, 'Internet', 'due', { category: 2 }),
  due(28, 'Garage', 'due', { category: 5 }),
  due(28, 'Kitchen', 'due'),
]

const meta = preview.meta({
  title: 'Components/DueCalendar',
  component: DueCalendar,
  args: {
    month: '2026-11',
    today: '2026-11-18',
    dues,
    colorOf: ({ category }) => (category ? `var(--series-${category})` : undefined),
    onChoose: fn(),
  },
  render: function Render(args) {
    const [chosen, setChosen] = useState(args.chosen)
    return (
      <DueCalendar
        {...args}
        chosen={chosen}
        onChoose={(day) => {
          setChosen(day)
          args.onChoose(day)
        }}
      />
    )
  },
})

/** Full: paid. A ring: still expected. The day with a line around it is today. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const day = canvas.getByRole('button', { name: /28 November: Garage, Kitchen$/ })
    await userEvent.click(day)
    await expect(args.onChoose).toHaveBeenLastCalledWith('2026-11-28')
    await expect(day).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(day)
    await expect(args.onChoose).toHaveBeenLastCalledWith(undefined)
  },
})
export const ChosenDay = meta.story({ args: { chosen: '2026-11-08' } })
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

const months = ['2026-10', '2026-11', '2026-12']
const byMonth = Object.fromEntries(
  months.map((month) => [month, dues.map((one) => ({ ...one, date: month + one.date.slice(7), state: month < '2026-11' ? 'paid' as const : month > '2026-11' ? 'due' as const : one.state }))]),
)

/** The weeks of the new month push the old ones aside, and then the dots come, day after day. */
export const AnotherMonth = meta.story({
  render: function Render(args) {
    const [month, setMonth] = useState('2026-11')
    return (
      <>
        <MonthPicker value={month} months={months} onValueChange={setMonth} single />
        <DueCalendar {...args} month={month} dues={byMonth[month]} />
      </>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Later month' }))
    await canvas.findByRole('group', { name: 'Days with payments, December 2026' })
    await canvas.findByRole('button', { name: /28 December: Garage/ })
    await expect(canvas.queryByRole('button', { name: /November:/ })).not.toBeInTheDocument()
  },
})

/** More on one day than there is room for. */
export const ManyOnOneDay = meta.story({
  args: { dues: ['Rent', 'Garage', 'Internet', 'Phone', 'School'].map((name) => due(1, name, 'due')) },
})
export const Nothing = meta.story({ args: { month: '2026-12', dues: [] } })
export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussian = meta.story({ globals: { language: 'ru' } })
