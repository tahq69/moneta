import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { LimitBar } from '@/components/LimitBar'
import { taxColor } from '@/lib/tax'

const meta = preview.meta({
  title: 'Components/LimitBar',
  component: LimitBar,
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
  args: {
    limit: 600_00,
    parts: [
      { color: taxColor('donation'), amount: 50_00 },
      { color: taxColor('health'), amount: 240_00 },
    ],
  },
})

export const Default = meta.story()

/** What is over the limit is cut off: the words beside the bar say how much it is. */
export const Full = meta.story({
  args: {
    parts: [
      { color: taxColor('donation'), amount: 50_00 },
      { color: taxColor('health'), amount: 400_00 },
      { color: taxColor('learning'), amount: 480_00 },
    ],
  },
  play: async ({ canvasElement }) => {
    const widths = [...canvasElement.querySelectorAll<HTMLElement>('[style]')].map((part) => Number.parseFloat(part.style.width))
    await expect(Math.round(widths.reduce((sum, width) => sum + width, 0))).toBe(100)
  },
})
export const Empty = meta.story({ args: { parts: [] } })
