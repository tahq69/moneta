import { expect, fn, screen } from 'storybook/test'

import { batches } from '#.storybook/fakeStatements'
import preview from '#.storybook/preview'
import { BatchSheet } from '@/components/BatchSheet'

const meta = preview.meta({
  title: 'Blocks/BatchSheet',
  component: BatchSheet,
  parameters: { docs: { story: { inline: false, height: '720px' } } },
  args: { open: true, onClose: fn(), batch: batches[0], account: 'Anna Swedbank Checking', onUndo: fn() },
})

export const Default = meta.story()
export const BalanceDiffers = meta.story({ args: { batch: batches[1], account: 'Shared Revolut Card' } })
/** The statement had no balance to compare with. */
export const WithoutBalance = meta.story({ args: { batch: batches[2] } })
export const Undo = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Undo this import' }))
    await screen.findByText(/64 payments will be removed/)
    await expect(args.onUndo).not.toHaveBeenCalled()
  },
})
