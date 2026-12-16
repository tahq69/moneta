import { expect, fn } from 'storybook/test'

import { series } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { SeriesNote } from '@/components/SeriesNote'

const up = { ...series[4], change: { kind: 'price' as const, from: 9_99, to: 11_99, on: '2026-11-26' } }
const gone = { ...series[9], change: { kind: 'stopped' as const, last: '2026-08-12' } }

const meta = preview.meta({
  title: 'Components/SeriesNote',
  component: SeriesNote,
  args: { series: up, named: true, onAnswer: fn(() => Promise.resolve()) },
  render: (args) => (
    <div className="max-w-2xl">
      <SeriesNote {...args} />
    </div>
  ),
})

/** What it means for a year says more than the two euros. */
export const CostsMore = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await canvas.findByText(/That is €24\.00 more a year/)
    await userEvent.click(canvas.getByRole('button', { name: 'Expect the new amount' }))
    await expect(args.onAnswer).toHaveBeenCalledWith('accept')
  },
})
export const CostsMoreOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const CostsLess = meta.story({ args: { series: { ...up, change: { ...up.change, from: 11_99, to: 9_99 } } } })

/** Nothing came for two periods. */
export const Stopped = meta.story({
  args: { series: gone },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'No, it goes on' }))
    await expect(args.onAnswer).toHaveBeenCalledWith('goesOn')
  },
})

/** On its own page the name is above it already. */
export const WithoutName = meta.story({ args: { series: gone, named: false } })
