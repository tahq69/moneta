import { expect, fn, screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { ProgressSheet } from '@/components/ProgressSheet'
import type { Progress } from '@/lib/debts'

const progress: Progress = {
  since: '2026-04-30',
  months: [
    { month: '2026-09', planned: 11_530_00, actual: 11_290_00 },
    { month: '2026-10', planned: 11_010_00, actual: 11_010_00 },
    { month: '2026-11', planned: 10_470_00, actual: 10_682_00 },
  ],
  interest: 607_08,
  steps: [],
}

const meta = preview.meta({
  title: 'Blocks/ProgressSheet',
  component: ProgressSheet,
  parameters: { docs: { story: { inline: false, height: '480px' } } },
  args: { open: true, onClose: fn(), progress },
})

/** The newest month comes first. Where both are the same, nothing more is said. */
export const Default = meta.story({
  play: async () => {
    await screen.findByText('€212.00 more')
    await expect(screen.getByText('€240.00 less')).toBeInTheDocument()
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
