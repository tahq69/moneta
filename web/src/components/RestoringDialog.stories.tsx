import { expect, fn, screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { RestoringDialog } from '@/components/RestoringDialog'

const meta = preview.meta({
  title: 'Blocks/RestoringDialog',
  component: RestoringDialog,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '300px' } } },
  args: { state: 'working', onLogIn: fn() },
})

/** Nothing can be pressed meanwhile. */
export const Working = meta.story({
  play: async () => {
    await screen.findByRole('alertdialog', { name: 'Bringing your budget back…' })
    await expect(screen.queryByRole('button')).not.toBeInTheDocument()
  },
})

export const Done = meta.story({
  args: { state: 'done' },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Log in' }))
    await expect(args.onLogIn).toHaveBeenCalled()
  },
})
