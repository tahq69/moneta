import { toast } from 'sonner'
import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { Toaster } from '@/components/ui/sonner'

const undo = { label: 'Undo', onClick: () => {} }

// The Toaster itself is already around every story, as it is in the app.
const meta = preview.meta({
  title: 'UI/Sonner',
  component: Toaster,
  parameters: { docs: { story: { inline: false, height: '300px' } } },
  beforeEach: () => {
    toast.dismiss()
  },
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => toast.success('Saved')}>
        Success
      </Button>
      <Button variant="outline" onClick={() => toast.error('Not saved. Try again.')}>
        Error
      </Button>
      <Button variant="outline" onClick={() => toast.warning('This file was imported before.')}>
        Warning
      </Button>
      <Button variant="outline" onClick={() => toast('Rule created, 37 transactions updated', { action: undo })}>
        With undo
      </Button>
    </div>
  ),
})

/** A plain message, without a colour: nothing went well or wrong, it only says what happened. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'With undo' }))
    await screen.findByText('Rule created, 37 transactions updated')
  },
})

export const Success = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Success' }))
    await screen.findByText('Saved')
  },
})

export const Failure = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Error' }))
    await screen.findByText('Not saved. Try again.')
  },
})

export const Warning = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Warning' }))
    await screen.findByText('This file was imported before.')
  },
})
