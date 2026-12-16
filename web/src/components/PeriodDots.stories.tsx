import { olderPayments } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { PeriodDots } from '@/components/PeriodDots'

const datesOf = (series: number) => olderPayments.filter((x) => x.series === series).map((x) => x.date)

const meta = preview.meta({
  title: 'Components/PeriodDots',
  component: PeriodDots,
  args: { dates: datesOf(1), every: 'month' },
})

/** One dot for each time it should have come. */
export const EveryMonth = meta.story()

/** Hollow: nothing came then. */
export const WithAGap = meta.story({
  args: { dates: datesOf(7) },
  play: async ({ canvas }) => {
    await canvas.findByText(/1 is missing$/)
  },
})

export const EveryThreeMonths = meta.story({ args: { dates: datesOf(8), every: 'quarter' } })
export const InLatvian = meta.story({ args: { dates: datesOf(7) }, globals: { language: 'lv' } })
