import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { move } from '#.storybook/fakeSavings'
import preview from '#.storybook/preview'
import { MoveSheet } from '@/components/MoveSheet'
import type { TransferTarget } from '@/lib/transactions'

const NAMES: Record<TransferTarget, string> = {
  1: 'Anna Swedbank Checking',
  2: 'Anna Swedbank Savings · car',
  3: 'Anna Swedbank Savings · holidays',
  6: 'Mia Swedbank Life Investment',
  outside: 'Own account that is not in Moneta',
}

const meta = preview.meta({
  title: 'Blocks/MoveSheet',
  component: MoveSheet,
  parameters: { docs: { story: { inline: false, height: '560px' } } },
  args: {
    open: true,
    onClose: fn(),
    move: move.out,
    side: 'out',
    accountOf: (id: TransferTarget) => NAMES[id],
    onCount: fn(),
    onSplit: fn(),
    onOpenPayment: fn(),
  },
  render: function Render(args) {
    const [counted, setCounted] = useState(args.move.counted)
    return (
      <MoveSheet
        {...args}
        move={{ ...args.move, counted }}
        onCount={(next) => {
          setCounted(next)
          args.onCount(next)
        }}
      />
    )
  },
})

export const TakenOut = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('switch', { name: 'Count as paid in or taken out' }))
    await waitFor(() => expect(args.onCount).toHaveBeenCalledWith(false))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const NotCounted = meta.story({ args: { move: move.notCounted, side: 'in' } })

/** One move that went through another account. It can be two transfers again. */
export const BetweenSavings = meta.story({
  args: { move: move.through, side: 'between' },
  play: async ({ args, userEvent }) => {
    await screen.findByText(/^Savings only changed places/)
    await userEvent.click(screen.getByRole('button', { name: 'These are two transfers' }))
    await waitFor(() => expect(args.onSplit).toHaveBeenCalledOnce())
  },
})
