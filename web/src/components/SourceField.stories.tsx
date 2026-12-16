import { expect, fn, screen, waitFor } from 'storybook/test'

import { scheduleFile } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { SourceField } from '@/components/SourceField'

const meta = preview.meta({
  title: 'Components/SourceField',
  component: SourceField,
  parameters: { docs: { story: { inline: false, height: '320px' } } },
  args: {
    label: 'Payment schedule',
    pasteLabel: 'Payments copied from the lender’s page',
    pasteHint: 'Copy the whole table with the dates and the amounts, and paste it here.',
    onRead: fn(() => Promise.resolve()),
  },
  render: (args) => (
    <div className="max-w-md">
      <SourceField {...args} />
    </div>
  ),
})

export const AFile = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.upload(canvas.getByLabelText('Payment schedule'), scheduleFile)
    await waitFor(() => expect(args.onRead).toHaveBeenCalledWith(scheduleFile))
  },
})

/** For banks that only show the payments on a page. */
export const PastedText = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Paste text instead' }))
    await userEvent.type(await screen.findByLabelText('Payments copied from the lender’s page'), '15.12.2026 212,00')
    await userEvent.click(screen.getByRole('button', { name: 'Continue' }))
    await waitFor(() => expect(args.onRead).toHaveBeenCalledWith('15.12.2026 212,00'))
  },
})

export const Reading = meta.story({
  args: { onRead: () => new Promise(() => {}) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.upload(canvas.getByLabelText('Payment schedule'), scheduleFile)
    await canvas.findByRole('status')
  },
})

export const CannotBeRead = meta.story({
  args: { onRead: () => Promise.reject(new Error('There are no payments in this file. Save the schedule as CSV and try again.')) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.upload(canvas.getByLabelText('Payment schedule'), scheduleFile)
    await canvas.findByRole('alert')
  },
})
