import { expect, fireEvent } from 'storybook/test'

import { olderPayments } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { AmountChart } from '@/components/AmountChart'

const of = (series: number) =>
  olderPayments.filter((x) => x.series === series).map(({ date, amount }) => ({ date, amount: Math.abs(amount) }))

const meta = preview.meta({
  title: 'Components/AmountChart',
  component: AmountChart,
  args: { payments: of(2), color: 'var(--series-1)' },
  render: (args) => (
    <div className="max-w-md">
      <AmountChart {...args} />
    </div>
  ),
})

/** Another amount each time. Fingers and arrow keys go from payment to payment. */
export const Varies = meta.story({
  play: async ({ canvas }) => {
    const chart = canvas.getByRole('slider', { name: 'How much it was each time' })
    await expect(chart).toHaveAttribute('aria-valuetext', '2 Sept 2026: €42.65')
    await fireEvent.change(chart, { target: { value: '0' } })
    await expect(chart).toHaveAttribute('aria-valuetext', '2 Dec 2025: €71.40')
  },
})
export const VariesOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** The dashed line is what is expected: the last one costs more. */
export const PriceWentUp = meta.story({
  args: { payments: [...of(5), { date: '2026-11-26', amount: 11_99 }], expected: 9_99, color: 'var(--series-2)' },
})

/** Less than was expected. */
export const PriceWentDown = meta.story({
  args: { payments: [...of(1), { date: '2026-10-10', amount: 430_00 }], expected: 520_00 },
})

export const OnlyTwo = meta.story({ args: { payments: of(9), expected: 138_00, color: 'var(--series-4)' } })
