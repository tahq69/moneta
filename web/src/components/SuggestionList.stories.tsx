import { expect, fn } from 'storybook/test'

import { olderPayments } from '#.storybook/fakeSeries'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { SuggestionList } from '@/components/SuggestionList'
import { viewCategories } from '@/lib/categories'
import type { Suggestion } from '@/lib/recurring'

const datesOf = (who: string) =>
  olderPayments.filter((x) => x.who === who).map(({ date, amount }) => ({ date, amount: Math.abs(amount) }))
const suggestions: Suggestion[] = [
  { key: 'a', name: 'Northern Mobile', kind: 'out', every: 'month', next: '2026-11-24', amount: 16_40, varies: true, category: category('Phone'), account: 4, payments: datesOf('Northern Mobile') },
  { key: 'b', name: 'Northwind Ltd', kind: 'in', every: 'month', next: '2026-12-04', amount: 1480_00, varies: false, category: category('Salary'), account: 1, payments: datesOf('Northwind Ltd') },
  { key: 'c', name: 'Anna', kind: 'move', every: 'month', next: '2026-12-03', amount: 100_00, varies: false, account: 1, payments: datesOf('Anna') },
]

const meta = preview.meta({
  title: 'Blocks/SuggestionList',
  component: SuggestionList,
  args: {
    suggestions,
    categories: viewCategories(categories, 'en'),
    accountOf: (id) => (id === 4 ? 'Jānis SEB Checking' : 'Anna Swedbank Checking'),
    onAdd: fn(() => Promise.resolve()),
    onDismiss: fn(() => Promise.resolve()),
  },
  render: (args) => (
    <div className="max-w-2xl">
      <SuggestionList {...args} />
    </div>
  ),
})

/** The dots show why Moneta asks. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Yes, add it : Northern Mobile' }))
    await expect(args.onAdd).toHaveBeenCalledWith(suggestions[0])
    await userEvent.click(canvas.getByRole('button', { name: 'No : Northwind Ltd' }))
    await expect(args.onDismiss).toHaveBeenCalledWith(suggestions[1])
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
