import preview from '#.storybook/preview'

import { Palette } from './Palette'

const meta = preview.meta({
  title: 'Directions/Palette',
  component: Palette,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '800px' } } },
})

export const Desktop = meta.story()
export const Phone = meta.story({ globals: { viewport: { value: 'phone' } } })
