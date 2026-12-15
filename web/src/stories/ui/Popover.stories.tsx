import { expect, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverDescription, PopoverHeader, PopoverTitle, PopoverTrigger } from '@/components/ui/popover'

const meta = preview.meta({
  title: 'UI/Popover',
  component: Popover,
  parameters: { layout: 'centered', docs: { story: { inline: false, height: '260px' } } },
  render: () => (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="outline">What is this?</Button>
      </PopoverTrigger>
      <PopoverContent aria-label="What is this?">
        <PopoverHeader>
          <PopoverTitle>Left this month</PopoverTitle>
          <PopoverDescription>What came in, without what was spent.</PopoverDescription>
        </PopoverHeader>
      </PopoverContent>
    </Popover>
  ),
})

export const Closed = meta.story()

export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await screen.findByRole('dialog', { name: 'What is this?' })
  },
})

/** Escape closes it, and the button has the focus again. */
export const WithTheKeyboard = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await screen.findByRole('dialog')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await expect(canvas.getByRole('button')).toHaveFocus()
  },
})
