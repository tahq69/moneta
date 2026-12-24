import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { AccountSheet } from '@/components/AccountSheet'

const meta = preview.meta({
  title: 'Blocks/AccountSheet',
  component: AccountSheet,
  parameters: { docs: { story: { inline: false, height: '860px' } } },
  args: {
    open: true,
    onClose: fn(),
    people,
    accounts,
    onSave: fn(() => Promise.resolve()),
    onArchive: fn(),
    onDelete: fn(),
    onForget: fn(),
  },
})

type User = { click: (element: Element) => Promise<void> }

async function choose(user: User, field: string, option: string) {
  const sheet = within(await screen.findByRole('dialog', { name: /account/i }))
  await user.click(sheet.getByLabelText(field))
  await user.click(await screen.findByRole('option', { name: option }))
  // A list that is still fading out is not ready to be checked.
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
}

export const New = meta.story()
export const NewOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** The name follows every choice. */
export const NameFollowsChoices = meta.story({
  play: async ({ args, userEvent }) => {
    await choose(userEvent, 'Owner', 'Shared')
    await choose(userEvent, 'Type', 'Card')
    await choose(userEvent, 'Bank', 'SEB')
    await screen.findByText('Shared SEB Card')
    await userEvent.type(screen.getByLabelText('Balance at the start'), '12,50')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        owner: 'shared',
        type: 'card',
        bank: 'SEB',
        label: '',
        openingBalance: 1250,
      }),
    )
  },
})

export const ListOpen = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByLabelText('Type'))
    await screen.findByRole('listbox')
  },
})

/** Two accounts may not look the same. */
export const NameTaken = meta.story({
  play: async ({ args, userEvent }) => {
    await choose(userEvent, 'Bank', 'Swedbank')
    await screen.findByText(/You already have “Anna Swedbank Checking”/)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

export const BankMissing = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

export const AnotherBank = meta.story({
  play: async ({ userEvent }) => {
    await choose(userEvent, 'Bank', 'Another bank')
    await userEvent.type(await screen.findByLabelText('Name of the bank'), 'Harbour Bank')
    await screen.findByText('Anna Harbour Bank Checking')
  },
})

/** Cash has no bank. */
export const Cash = meta.story({
  play: async ({ userEvent }) => {
    await choose(userEvent, 'Type', 'Cash')
    await expect(screen.queryByLabelText('Bank')).not.toBeInTheDocument()
    await screen.findByLabelText('Cash at the start')
    await screen.findByLabelText('On this day')
  },
})

/** A loan asks for the amount owed, without a minus, and saves it as money owed. */
export const Loan = meta.story({
  args: { account: accounts[7] },
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByLabelText('Amount owed at the start')).toHaveValue('9000.00')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ openingBalance: -9000_00 })),
    )
  },
})

/** What Moneta learned from statements and transfers. A wrong one can be taken away. */
export const KnownNames = meta.story({
  args: { account: accounts[1] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Remove “To savings, car”' }))
    await waitFor(() => expect(args.onForget).toHaveBeenCalledWith(accounts[1], accounts[1].knownAs![1]))
  },
})

/** It has payments: archiving is possible, deleting is not. */
export const Change = meta.story({
  args: { account: accounts[0] },
  play: async () => {
    await screen.findByRole('button', { name: 'Archive' })
    await expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  },
})

export const ChangeWithoutPayments = meta.story({
  args: { account: accounts[4] },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
  },
})

export const Archived = meta.story({ args: { account: accounts[8] } })

/** What is paid into a pension fund gives some tax back. Moneta cannot see from the bank that it is one. */
export const PensionFund = meta.story({
  args: { taxRefund: true },
  play: async ({ args, userEvent }) => {
    await choose(userEvent, 'Type', 'Investment')
    await choose(userEvent, 'Bank', 'SEB')
    await choose(userEvent, 'Tax refund', 'Pension fund')
    await userEvent.type(screen.getByLabelText('Balance at the start'), '0')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ type: 'investment', tax: 'pension' })))
  },
})
