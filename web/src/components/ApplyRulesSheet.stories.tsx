import { expect, fn, screen, waitFor } from 'storybook/test'

import { categories, category, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { ApplyRulesSheet } from '@/components/ApplyRulesSheet'
import { viewCategories } from '@/lib/categories'
import type { RuleChanges } from '@/lib/rules'

const of = (...names: string[]) => transactions.filter((x) => names.includes(x.who ?? ''))
const changes: RuleChanges[] = [
  {
    id: 1,
    name: 'Corner Shop → Groceries',
    category: category('Groceries'),
    payments: of('Corner Shop').map((x) => ({ ...x, category: undefined })),
  },
  { id: 2, name: 'Cinema → Gifts', category: category('Gifts'), payments: of('Cinema Riverside', 'Garden Café') },
]

const meta = preview.meta({
  title: 'Blocks/ApplyRulesSheet',
  component: ApplyRulesSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    categories: viewCategories(categories, 'en'),
    onCheck: () => Promise.resolve(changes),
    onApply: fn(() => Promise.resolve()),
  },
})

/** What each rule would change. A rule opens to show its payments. */
export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: /^Cinema → Gifts/ }))
    await screen.findByText(/Now in Entertainment/)
    await userEvent.click(screen.getByRole('button', { name: 'Change 10 payments' }))
    await waitFor(() => expect(args.onApply).toHaveBeenCalledOnce())
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const NothingChanges = meta.story({
  args: { onCheck: () => Promise.resolve([]) },
  play: async () => {
    await screen.findByText('Everything is in order')
  },
})

export const Looking = meta.story({ args: { onCheck: () => new Promise(() => {}) } })

export const NotChecked = meta.story({
  args: { onCheck: () => Promise.reject(new Error('Cannot reach Moneta. Start it again from the Start menu, then try again.')) },
  play: async () => {
    await screen.findByRole('alert')
  },
})
