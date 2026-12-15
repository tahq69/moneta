import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import { transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { WordPicker } from '@/components/WordPicker'
import { startConditions } from '@/lib/rules'

const of = (who: string) => transactions.find((x) => x.who === who)!

const meta = preview.meta({
  title: 'Components/WordPicker',
  component: WordPicker,
  args: { payment: of('Old Town Bistro'), conditions: startConditions(of('Old Town Bistro')), onChange: fn() },
  render: function Render(args) {
    const [conditions, setConditions] = useState(args.conditions)
    return (
      <div className="max-w-md">
        <WordPicker
          {...args}
          conditions={conditions}
          onChange={(next) => {
            setConditions(next)
            args.onChange(next)
          }}
        />
      </div>
    )
  },
})

/** Words that stand together are one phrase. Pressing the one in the middle makes two of it. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Town' }))
    await expect(args.onChange).toHaveBeenLastCalledWith([
      { kind: 'text', place: 'who', fit: 'contains', words: ['Old'] },
      { kind: 'text', place: 'who', fit: 'contains', words: ['Bistro'] },
    ])
    await userEvent.click(canvas.getByRole('button', { name: 'Town' }))
    await expect(args.onChange).toHaveBeenLastCalledWith([
      { kind: 'text', place: 'who', fit: 'contains', words: ['Old Town Bistro'] },
    ])
  },
})

/** Numbers change from payment to payment, so they are not chosen at first. */
export const WithNumbers = meta.story({
  args: { payment: of('Fuel Stop 24'), conditions: startConditions(of('Fuel Stop 24')) },
})

const long = of('Mountain Outdoor International Equipment Store')
export const LongText = meta.story({ args: { payment: long, conditions: startConditions(long) } })
export const LongTextOnPhone = meta.story({
  args: { payment: long, conditions: startConditions(long) },
  globals: { viewport: { value: 'phone' } },
})
