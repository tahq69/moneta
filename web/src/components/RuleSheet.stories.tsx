import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { rules } from '#.storybook/fakeRules'
import { categories } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { RuleSheet } from '@/components/RuleSheet'
import { viewCategories } from '@/lib/categories'

const views = viewCategories(categories, 'en')
const one = (index: number) => ({ rule: rules[index], category: views.get(rules[index].category) })

const meta = preview.meta({
  title: 'Blocks/RuleSheet',
  component: RuleSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    rule: { ...rules[0], payments: 8, last: '2026-11-30' },
    category: views.get(rules[0].category),
    accountOf: () => 'Anna Swedbank Checking',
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
export const WithName = meta.story({ args: { ...one(5), rule: { ...rules[5], payments: 2, last: '2026-11-10' } } })

/** A ready-made one that waits for its first payment. */
export const NotUsed = meta.story({
  args: one(7),
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledWith(false))
  },
})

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
