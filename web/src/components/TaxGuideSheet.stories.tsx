import { expect, fn, screen } from 'storybook/test'

import { taxLimits } from '#.storybook/fakeTax'
import preview from '#.storybook/preview'
import { TaxGuideSheet } from '@/components/TaxGuideSheet'

const meta = preview.meta({
  title: 'Blocks/TaxGuideSheet',
  component: TaxGuideSheet,
  parameters: { docs: { story: { inline: false, height: '1100px' } } },
  args: { open: true, onClose: fn(), limits: taxLimits(2025) },
  play: async () => {
    await expect(await screen.findAllByRole('link')).toHaveLength(2)
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussianOnPhone = meta.story({ globals: { language: 'ru', viewport: { value: 'phone' } } })
