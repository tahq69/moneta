import { expect, fn } from 'storybook/test'

import { hint } from '#.storybook/fakeSavings'
import preview from '#.storybook/preview'
import { ChainCheck } from '@/components/ChainCheck'
import type { TransferTarget } from '@/lib/transactions'

const NAMES: Record<TransferTarget, string> = {
  1: 'Anna Swedbank Checking',
  2: 'Anna Swedbank Savings · car',
  6: 'Mia Swedbank Life Investment',
  outside: '',
}

const meta = preview.meta({
  title: 'Blocks/ChainCheck',
  component: ChainCheck,
  args: { hint, accountOf: (id: TransferTarget) => NAMES[id], onAnswer: fn(() => Promise.resolve()) },
  render: (args) => (
    <div className="max-w-2xl">
      <ChainCheck {...args} />
    </div>
  ),
})

/** Money left one savings account and the same amount soon came to another one. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Yes, one move' }))
    await expect(args.onAnswer).toHaveBeenCalledWith(true)
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
