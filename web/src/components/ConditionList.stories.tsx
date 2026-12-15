import { useState } from 'react'
import { expect, fn, screen } from 'storybook/test'

import { transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { ConditionList } from '@/components/ConditionList'

const meta = preview.meta({
  title: 'Components/ConditionList',
  component: ConditionList,
  args: {
    conditions: [],
    onChange: fn(),
    accounts: [
      { id: 1, name: 'Anna Swedbank Checking' },
      { id: 4, name: 'Jānis SEB Checking' },
      { id: 7, name: 'Shared Revolut Card' },
    ],
  },
  render: function Render(args) {
    const [conditions, setConditions] = useState(args.conditions)
    return (
      <div className="max-w-md">
        <ConditionList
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

export const Empty = meta.story()

/** A new line starts with what the payment has. Of each kind but the words there is one at most. */
export const FromPayment = meta.story({
  args: { payment: transactions.find((x) => x.who === 'Quick Net') },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Amount' }))
    await expect(args.onChange).toHaveBeenLastCalledWith([{ kind: 'amount', fit: 'is', amount: 19_99 }])
    await expect(canvas.queryByRole('button', { name: 'Amount' })).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('combobox', { name: /^Amount/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'about (10% more or less)' }))
    await expect(args.onChange).toHaveBeenLastCalledWith([{ kind: 'amount', fit: 'about', amount: 19_99 }])
  },
})

const everything = [
  { kind: 'text', place: 'any', fit: 'contains', words: ['corner shop', 'market'] },
  { kind: 'direction', direction: 'out' },
  { kind: 'account', account: 1 },
  { kind: 'amount', fit: 'between', amount: 20_00, to: 40_00 },
] as const
const args = { conditions: everything.map((c) => ('words' in c ? { ...c, words: [...c.words] } : c)) }

export const Everything = meta.story({
  args,
  play: async ({ canvas, userEvent }) => {
    const [first] = canvas.getAllByRole('button', { name: 'Remove this line' })
    await userEvent.click(first)
    await expect(canvas.queryByRole('textbox', { name: 'Words' })).not.toBeInTheDocument()
  },
})
export const EverythingOnPhone = meta.story({ args, globals: { viewport: { value: 'phone' } } })
