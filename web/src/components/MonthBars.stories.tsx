import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { MonthBars } from '@/components/MonthBars'
import { moveMonth } from '@/lib/transactions'

const from = (first: string, cents: number[]) => cents.map((amount, i) => ({ month: moveMonth(first, i), amount }))

const meta = preview.meta({
  title: 'Blocks/MonthBars',
  component: MonthBars,
  args: {
    label: 'Month by month',
    months: from('2025-12', [52_10, 104_75, 95_30, 103_25, 184_00, 107_90, 64_15, 0, 103_60, 18_00, 470_02, 163_04]),
    color: 'var(--series-2)',
    onChoose: fn(),
  },
  render: function Render(args) {
    const [chosen, setChosen] = useState(args.chosen)
    return (
      <div className="max-w-md">
        <MonthBars
          {...args}
          chosen={chosen}
          onChoose={(month) => {
            setChosen(month)
            args.onChoose(month)
          }}
        />
      </div>
    )
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** The number is about all months, until one is pointed at or chosen. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await canvas.findByText('€1,466.11')
    const october = canvas.getByRole('button', { name: 'October 2026: €470.02' })
    await userEvent.click(october)
    await expect(args.onChoose).toHaveBeenLastCalledWith('2026-10')
    await canvas.findByText('€470.02')
    await userEvent.click(october)
    await expect(args.onChoose).toHaveBeenLastCalledWith(undefined)
  },
})
export const OnPhone = meta.story({ globals: onPhone })
export const OneChosen = meta.story({ args: { chosen: '2026-04' } })

/** A few months stay together. In the last one money came back. */
export const AFewWithMoneyBack = meta.story({
  args: { months: from('2026-05', [412_60, 134_90, 1511_68, -100_00]), color: 'var(--series-5)' },
})

/** More than a thumb could hit: the last 12 are drawn, and the table has every one. */
export const ManyYears = meta.story({
  args: { months: from('2024-01', Array.from({ length: 35 }, (_, i) => 40_00 + ((i * 37) % 60) * 100)) },
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getAllByRole('button', { name: /20\d\d:/ })).toHaveLength(12)
    await canvas.findByText('The last 12 months. The table has all of them.')
    await userEvent.click(canvas.getByRole('button', { name: 'Show as a table' }))
    await expect(canvas.getAllByRole('row')).toHaveLength(36)
  },
})
