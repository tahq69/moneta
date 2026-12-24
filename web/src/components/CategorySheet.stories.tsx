import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { categories as plain, category, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { CategorySheet } from '@/components/CategorySheet'

const categories = plain.map((c) => ({ ...c, payments: transactions.filter((x) => x.category === c.id).length }))
const of = (name: string) => categories.find((c) => c.id === category(name))!
const own = categories.at(-1)!

const meta = preview.meta({
  title: 'Blocks/CategorySheet',
  component: CategorySheet,
  parameters: { docs: { story: { inline: false, height: '860px' } } },
  args: {
    open: true,
    onClose: fn(),
    categories,
    onSave: fn(() => Promise.resolve()),
    onDelete: fn(() => Promise.resolve()),
  },
})

export const New = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Garden')
    await userEvent.click(screen.getByRole('radio', { name: 'Green' }))
    await userEvent.click(screen.getByRole('radio', { name: 'Flower' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        names: { en: 'Garden' },
        kind: 'spending',
        parent: undefined,
        icon: 'flower',
        color: 6,
      }),
    )
  },
})
export const NewOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Change = meta.story({ args: { category: of('Groceries') } })

/** It has the colour of the one it is a part of. */
export const Inside = meta.story({
  args: { category: of('Pharmacy') },
  play: async () => {
    await screen.findByText('Health › Pharmacy')
    await expect(screen.queryByRole('radio', { name: 'Violet' })).not.toBeInTheDocument()
  },
})

/** Two categories in one place may not look the same. */
export const NameTaken = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'gifts')
    await screen.findByText(/You already have “gifts” here/)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

/** The name people see is the one to change, also when it is in another language. */
export const NamedInOneLanguage = meta.story({
  args: { category: own },
  play: async () => {
    await expect(await screen.findByLabelText('Name')).toHaveValue('Makšķerēšana')
  },
})

/** First the categories inside it have to go. */
export const HasOthersInside = meta.story({
  args: { category: of('Housing') },
  play: async () => {
    await screen.findByText(/This category has others in it/)
    await expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument()
  },
})

export const DeleteUnused = meta.story({
  args: { category: of('Gifts') },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(of('Gifts')))
  },
})

/** What used it needs another place. */
export const DeleteUsed = meta.story({
  args: { category: of('Groceries') },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await screen.findByRole('dialog', { name: 'Delete “Groceries”?' })
    await screen.findByText(/payments, 2 rules/)
  },
})

/** What doctors cost is a part of the tax refund by itself. */
export const ForTheTaxRefund = meta.story({
  args: { category: of('Doctors'), taxRefund: true },
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByLabelText('Tax refund')).toHaveTextContent('Health')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ tax: 'health' })))
  },
})

/** Wages are never a part of it. */
export const IncomeIsNotAsked = meta.story({
  args: { category: of('Salary'), taxRefund: true },
  play: async () => {
    await screen.findByLabelText('Name')
    await expect(screen.queryByLabelText('Tax refund')).not.toBeInTheDocument()
  },
})
