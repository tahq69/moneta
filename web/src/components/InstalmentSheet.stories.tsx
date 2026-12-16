import { expect, fn, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { InstalmentSheet } from '@/components/InstalmentSheet'
import type { Instalment } from '@/lib/debts'

const instalment: Instalment = {
  id: 8,
  date: '2026-12-15',
  principal: 181_75,
  interest: 30_25,
  fee: 0,
  left: 5970_64,
  state: 'next',
}

const meta = preview.meta({
  title: 'Blocks/InstalmentSheet',
  component: InstalmentSheet,
  parameters: { docs: { story: { inline: false, height: '720px' } } },
  args: { open: true, onClose: fn(), instalment, date: '2027-01-15', onSave: fn(() => Promise.resolve()), onDelete: fn() },
})

/** The sum follows the parts. */
export const Change = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Fee'), '2.50')
    await screen.findByText('€214.50')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({ date: '2026-12-15', principal: 181_75, interest: 30_25, fee: 2_50 }),
    )
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** What came for it, and when. */
export const PaidLate = meta.story({
  args: { instalment: { ...instalment, state: 'late', paid: { date: '2026-12-29', amount: 212_00 } } },
  play: async () => {
    await screen.findByText('Paid late · €212.00, 29 Dec 2026')
  },
})

export const New = meta.story({
  args: { instalment: undefined, onDelete: undefined },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Write an amount larger than zero.')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

export const NotSaved = meta.story({
  args: { onSave: () => Promise.reject(new Error('The payment was not saved. Please try again.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The payment was not saved. Please try again.')
  },
})
