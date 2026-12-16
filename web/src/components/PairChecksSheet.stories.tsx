import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { payment, transactions } from '#.storybook/fakeTransactions'
import { checksOf } from '#.storybook/fakeTransfers'
import preview from '#.storybook/preview'
import { PairChecksSheet } from '@/components/PairChecksSheet'
import type { PairCheck } from '@/lib/transactions'

const NAMES: Record<number, string> = {
  1: 'Anna Swedbank Checking',
  3: 'Anna Swedbank Savings · holidays',
  4: 'Jānis SEB Checking',
  7: 'Shared Revolut Card',
}
const one = checksOf(transactions, [])
const several: PairCheck = {
  id: 2,
  payment: { ...payment(2), who: 'Anna', description: 'Dinner', amount: -40_00 },
  candidates: [
    { ...payment(205), id: 302, account: 1, amount: 40_00, date: '2026-11-29', who: 'Anna', description: 'Top-up' },
    { ...payment(205), id: 303, account: 4, amount: 40_00, date: '2026-11-30', who: 'Anna', description: 'For dinner' },
  ],
}

const meta = preview.meta({
  title: 'Blocks/PairChecksSheet',
  component: PairChecksSheet,
  parameters: { docs: { story: { inline: false, height: '640px' } } },
  args: {
    open: true,
    onClose: fn(),
    checks: one,
    accountOf: (id: number) => NAMES[id],
    onAnswer: fn(() => Promise.resolve()),
  },
})

export const OnePair = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Yes, a transfer' }))
    await waitFor(() => expect(args.onAnswer).toHaveBeenCalledWith(one[0], one[0].candidates[0]))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** The same amount came to two accounts: people say which one it is. */
export const NotClearWhich = meta.story({
  args: { checks: [several] },
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByRole('button', { name: 'Yes, a transfer' })).toBeDisabled()
    await userEvent.click(screen.getByRole('radio', { name: /^Jānis SEB Checking/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Yes, a transfer' }))
    await waitFor(() => expect(args.onAnswer).toHaveBeenCalledWith(several, several.candidates[1]))
  },
})

/** Every answer takes one away. */
export const UntilAllAreAnswered = meta.story({
  args: { checks: [...one, several] },
  render: function Render({ checks: all, ...args }) {
    const [checks, setChecks] = useState(all)
    return (
      <PairChecksSheet
        {...args}
        checks={checks}
        onAnswer={async (check) => setChecks((list) => list.filter((c) => c !== check))}
      />
    )
  },
  play: async ({ userEvent }) => {
    await userEvent.click((await screen.findAllByRole('button', { name: 'No' }))[0])
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'No' })).toHaveLength(1))
    await userEvent.click(screen.getByRole('button', { name: 'No' }))
    await screen.findByText('That was all of them')
  },
})
