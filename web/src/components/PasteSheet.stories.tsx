import { fn, screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { PasteSheet } from '@/components/PasteSheet'

const meta = preview.meta({
  title: 'Blocks/PasteSheet',
  component: PasteSheet,
  parameters: { docs: { story: { inline: false, height: '640px' } } },
  args: {
    open: true,
    onClose: fn(),
    label: 'Payments copied from the bank’s page',
    hint: 'Copy the whole table in the internet bank, with the dates and the amounts, and paste it here.',
    onPaste: fn(() => Promise.resolve()),
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const NotReadable = meta.story({
  args: { onPaste: () => Promise.reject(new Error('There are no payments in this text. Copy the whole table and try again.')) },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByRole('textbox'), 'hello')
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await screen.findByRole('alert')
  },
})
