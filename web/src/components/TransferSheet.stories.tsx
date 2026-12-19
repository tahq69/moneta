import { expect, fn, screen, waitFor } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import { payment, transactions } from '#.storybook/fakeTransactions'
import { otherSides, unlink } from '#.storybook/fakeTransfers'
import preview from '#.storybook/preview'
import { TransferSheet } from '@/components/TransferSheet'
import type { Transaction } from '@/lib/transactions'

const JANIS = 4
const REVOLUT = 203
const POLICY = 205

const meta = preview.meta({
  title: 'Blocks/TransferSheet',
  component: TransferSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    transaction: payment(JANIS),
    accounts,
    people,
    onFind: (x: Transaction) => Promise.resolve(otherSides(unlink(transactions, x.id), x)),
    onSave: fn(() => Promise.resolve()),
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** The same amount came to another account: when there is only one, it is chosen already. */
export const OtherSideFound = meta.story({
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByRole('radio', { name: /^Anna Swedbank Savings ·\sholidays/ })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(3, 211))
  },
})
export const OtherSideFoundOnPhone = meta.story({ globals: onPhone })

/** Not clear which one it is: people choose. */
export const SeveralFound = meta.story({
  args: { onFind: () => Promise.resolve([payment(211), { ...payment(211), id: 212, account: 7, date: '2026-11-30', who: 'Jānis' }]) },
  play: async ({ args, userEvent }) => {
    await screen.findAllByRole('radio')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Choose the account on the other side.')
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('radio', { name: /^Shared Revolut Card/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(7, 212))
  },
})

/** Nothing fits yet. What happens with the other side depends on the account. */
export const NothingFound = meta.story({
  args: { transaction: payment(2) },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByLabelText(/^Which account did it go to/))
    await userEvent.click(await screen.findByRole('option', { name: 'Mia Swedbank Life Investment' }))
    // Under load the list may still be closing when the accessibility check runs.
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await screen.findByText(/Moneta adds the money there itself\. It counts as paid in to savings\./)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(6, undefined))
  },
})

/** It is a transfer already, and another account can be chosen. */
export const Change = meta.story({
  args: { transaction: payment(REVOLUT) },
  play: async () => {
    await expect(await screen.findByRole('radio', { name: /^Shared Revolut Card/ })).toBeChecked()
  },
})

/** The side that Moneta added is no payment to choose: only the account is. */
export const ChangeAdded = meta.story({
  args: { transaction: payment(POLICY) },
  play: async () => {
    await screen.findByText(/^That account has no statements/)
  },
})

export const Looking = meta.story({ args: { onFind: () => new Promise(() => {}) } })

export const NotSaved = meta.story({
  args: { onSave: fn(() => Promise.reject(new Error('The payment was not saved. Please try again.'))) },
  play: async ({ userEvent }) => {
    await screen.findAllByRole('radio')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('The payment was not saved. Please try again.')
  },
})
