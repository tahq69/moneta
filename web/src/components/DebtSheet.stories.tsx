import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { DebtSheet } from '@/components/DebtSheet'

const meta = preview.meta({
  title: 'Blocks/DebtSheet',
  component: DebtSheet,
  parameters: { docs: { story: { inline: false, height: '820px' } } },
  args: {
    open: true,
    onClose: fn(),
    today: '2026-11-30',
    onSave: fn(() => Promise.resolve()),
    onClosed: fn(),
    onDelete: fn(),
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const New = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Bicycle')
    await userEvent.type(screen.getByLabelText('Left to pay'), '900')
    await userEvent.type(screen.getByLabelText('Payment each month'), '75')
    await userEvent.type(screen.getByLabelText('Interest rate a year, %'), '9,5')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Bicycle', balance: 900_00, payment: 75_00, rate: 950, asOf: '2026-11-30', original: undefined }),
      ),
    )
  },
})
export const NewOnPhone = meta.story({ globals: onPhone })

/** Found in a payment: who lent it and the number of the contract are known. */
export const FromAPayment = meta.story({ args: { start: { lender: 'Quick Loan Ltd', reference: 'QL-9032' } } })

/** Nothing is saved without the two amounts. */
export const AmountsMissing = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Bicycle')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await expect(await screen.findAllByText('Write an amount larger than zero.')).toHaveLength(2)
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

/** It warns while the debt is being written down. */
export const NeverEnds = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Left to pay'), '5400')
    await userEvent.type(screen.getByLabelText('Payment each month'), '100')
    await userEvent.type(screen.getByLabelText('Interest rate a year, %'), '24')
    await screen.findByText('It never ends like this')
  },
})

export const Change = meta.story({
  args: { debt: debtViews[0] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'It is paid off' }))
    await expect(args.onClosed).toHaveBeenCalledWith(true)
  },
})
export const ChangeOnPhone = meta.story({ args: { debt: debtViews[0] }, globals: onPhone })
export const PaidOff = meta.story({ args: { debt: debtViews[4] } })

export const AskBeforeDelete = meta.story({
  args: { debt: debtViews[0] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await dialog.findByText('Delete “Car leasing”?')
    await expect(args.onDelete).not.toHaveBeenCalled()
  },
})

export const NotSaved = meta.story({
  args: { debt: debtViews[0], onSave: () => Promise.reject(new Error('The debt was not saved. Please try again.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The debt was not saved. Please try again.')
  },
})
