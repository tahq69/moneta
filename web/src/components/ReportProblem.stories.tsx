import preview from '#.storybook/preview'
import { ReportProblem } from '@/components/ReportProblem'

const meta = preview.meta({
  title: 'Components/ReportProblem',
  component: ReportProblem,
  args: { here: true },
})

export const OnThisPc = meta.story()

/** A phone has no logs: they are on the computer with Moneta. */
export const OnAPhone = meta.story({ args: { here: false } })
