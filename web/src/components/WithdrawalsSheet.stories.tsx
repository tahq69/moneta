import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { accounts as family, people } from '#.storybook/fakeHousehold'
import { categories, category, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { WithdrawalsSheet } from '@/components/WithdrawalsSheet'
import { viewCategories } from '@/lib/categories'

const one = transactions.find((x) => x.category === category('Cash withdrawals'))!
const another = { ...one, id: 900, date: '2026-11-21', amount: -100_00, fee: undefined }
const views = viewCategories(categories, 'en')

const meta = preview.meta({
  title: 'Blocks/WithdrawalsSheet',
  component: WithdrawalsSheet,
  parameters: { docs: { story: { inline: false, height: '640px' } } },
  args: {
    open: true,
    onClose: fn(),
    withdrawals: [one],
    accounts: [...family, { ...family[4], id: 20, owner: 1 }],
    people,
    categoryOf: (id?: number) => (id === undefined ? undefined : views.get(id)),
    onAnswer: fn(() => Promise.resolve()),
  },
})

/** From a shared card: anybody could have taken it. */
export const FromASharedCard = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Jānis Cash' }))
    await waitFor(() => expect(args.onAnswer).toHaveBeenCalledWith(one, 5))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** Every answer takes one away. */
export const UntilAllAreAnswered = meta.story({
  args: { withdrawals: [another, one] },
  render: function Render({ withdrawals: all, ...args }) {
    const [withdrawals, setWithdrawals] = useState(all)
    return (
      <WithdrawalsSheet {...args} withdrawals={withdrawals} onAnswer={async (x) => setWithdrawals((list) => list.filter((w) => w !== x))} />
    )
  },
  play: async ({ userEvent }) => {
    await userEvent.click((await screen.findAllByRole('button', { name: /^Nobody follows it/ }))[0])
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Anna Cash' })).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'Anna Cash' }))
    await screen.findByText('That was all of them')
  },
})
