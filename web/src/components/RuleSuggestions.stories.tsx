import { expect, fn } from 'storybook/test'

import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { RuleSuggestions } from '@/components/RuleSuggestions'
import { viewCategories } from '@/lib/categories'
import type { RuleSuggestion } from '@/lib/rules'

const views = viewCategories(categories, 'en')
const suggestions: RuleSuggestion[] = [
  { key: 'a', words: '“Garden Café”', category: category('Cafes and restaurants'), payment: 5001, byHand: 4, changes: 2 },
  { key: 'b', words: '“Bakery on the Square”', category: category('Groceries'), payment: 5002, byHand: 3, changes: 0 },
]

const meta = preview.meta({
  title: 'Blocks/RuleSuggestions',
  component: RuleSuggestions,
  args: {
    suggestions,
    categories: views,
    debts: [],
    resultOf: (suggestion) => views.get(suggestion.category!)!.name,
    onMake: fn(),
    onDismiss: fn(() => Promise.resolve()),
  },
  render: (args) => (
    <div className="max-w-xl">
      <RuleSuggestions {...args} />
    </div>
  ),
})

/** What people chose by hand several times. The rule opens with everything filled in, and is saved there. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Make the rule : “Garden Café”' }))
    await expect(args.onMake).toHaveBeenCalledWith(suggestions[0])
    await userEvent.click(canvas.getByRole('button', { name: 'No : “Bakery on the Square”' }))
    await expect(args.onDismiss).toHaveBeenCalledWith(suggestions[1])
  },
})
/** Three at a time. */
export const Many = meta.story({
  args: { suggestions: [...suggestions, ...suggestions].map((s, i) => ({ ...s, key: String(i) })) },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(3)
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const InLatvian = meta.story({ globals: { language: 'lv' } })
