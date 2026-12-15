import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { UpdatingDialog } from '@/components/UpdatingDialog'

const meta = preview.meta({
  title: 'Blocks/UpdatingDialog',
  component: UpdatingDialog,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '300px' } } },
  // The same version as the fake API reports, or the page would reload.
  args: { open: true, started: true, from: '0.1.0' },
  play: async () => {
    await screen.findByRole('alertdialog', { name: 'Updating Moneta…' })
  },
})

export const Installing = meta.story()

/** After three minutes without an answer. */
export const TakesLong = meta.story({
  args: { longWait: 0 },
  play: async () => {
    await screen.findByRole('alertdialog', { name: 'The update takes longer than usual' })
  },
})
