import { screen } from 'storybook/test'

import { openMenu } from '#.storybook/a11y'
import preview from '#.storybook/preview'
import { PreferencesMenu } from '@/components/PreferencesMenu'

const meta = preview.meta({
  title: 'Blocks/PreferencesMenu',
  component: PreferencesMenu,
  parameters: { layout: 'centered', docs: { story: { inline: false, height: '420px' } } },
})

export const Closed = meta.story()

export const Open = meta.story({
  parameters: { a11y: openMenu },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await screen.findByRole('menu')
  },
})
