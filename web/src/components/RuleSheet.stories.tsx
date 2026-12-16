import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import { rules } from '#.storybook/fakeRules'
import { categories } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { RuleSheet } from '@/components/RuleSheet'
import { viewCategories } from '@/lib/categories'

const views = viewCategories(categories, 'en')
const one = (id: number) => {
  const rule = rules.find((r) => r.id === id)!
  return { rule, category: rule.category === undefined ? undefined : views.get(rule.category) }
}

const meta = preview.meta({
  title: 'Blocks/RuleSheet',
  component: RuleSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    ...one(1),
    rule: { ...one(1).rule, payments: 8, last: '2026-11-30' },
    accountOf: () => 'Anna Swedbank Checking',
    debts: debtViews,
    first: false,
    onToggle: fn(),
    onChange: fn(),
    onFirst: fn(),
    onOpenPayments: fn(),
    onDelete: fn(),
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** With a name of its own, and several things that all must fit. */
export const WithName = meta.story({ args: { ...one(6), rule: { ...one(6).rule, payments: 2, last: '2026-11-10' } } })

/** A ready-made one that waits for its first payment. */
export const NotUsed = meta.story({
  args: one(8),
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(false))
  },
})

/** Its payments are transfers to another own account. */
export const Transfers = meta.story({
  args: {
    ...one(11),
    rule: { ...one(11).rule, payments: 2, last: '2026-11-03' },
    accountOf: (id) => (id === 1 ? 'Anna Swedbank Checking' : 'Anna Swedbank Savings · car'),
  },
  play: async ({ args, userEvent }) => {
    await screen.findByText('Are transfers, the other account is')
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete, undo transfers' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(true))
  },
})

/** Its payments pay a debt back. */
export const Debts = meta.story({
  args: { ...one(13), rule: { ...one(13).rule, payments: 2, last: '2026-11-16' } },
  play: async ({ args, userEvent }) => {
    await screen.findByText('Pay back a debt')
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete, keep the payments of debts' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(false))
  },
})

/** One rule for all loans of a bank. */
export const DebtByItsNumber = meta.story({ args: { ...one(15), rule: { ...one(15).rule, payments: 2, last: '2026-11-05' } } })

/** Its payments can keep their category. */
export const DeleteUsed = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete, keep categories' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(false))
  },
})

/** How it asks. */
export const AskBeforeDelete = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
  },
})
export const AskBeforeDeleteOnPhone = meta.story({
  globals: onPhone,
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await screen.findByRole('alertdialog')
  },
})
