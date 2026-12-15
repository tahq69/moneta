import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { ConfirmDialog } from '@/components/ConfirmDialog'
import { Button } from '@/components/ui/button'

const meta = preview.meta({
  title: 'Components/ConfirmDialog',
  component: ConfirmDialog,
  parameters: { docs: { story: { inline: false, height: '320px' } } },
  args: {
    title: 'Delete “Anna Cash”?',
    text: 'It has no payments, so nothing else changes.',
    action: 'Delete',
    onConfirm: () => {},
    children: <Button variant="destructive">Delete</Button>,
  },
})

export const Closed = meta.story()

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
  },
})
