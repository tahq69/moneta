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
  render: () => (
    <div className="flex flex-wrap gap-2">
      <Button variant="outline" onClick={() => toast.success('Saved')}>
        Success
      </Button>
      <Button variant="outline" onClick={() => toast.error('Not saved. Try again.')}>
        Error
      </Button>
      <Button variant="outline" onClick={() => toast('Rule created, 37 transactions updated', { action: undo })}>
        With undo
      </Button>
    </div>
  ),
})

export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'With undo' }))
    await screen.findByText('Rule created, 37 transactions updated')
  },
})
