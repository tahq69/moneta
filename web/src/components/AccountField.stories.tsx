import { useState } from 'react'
import { expect, screen } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { AccountField } from '@/components/AccountField'
import type { TransferTarget } from '@/lib/transactions'

const meta = preview.meta({
  title: 'Components/AccountField',
  component: AccountField,
  parameters: { docs: { story: { inline: false, height: '460px' } } },
  args: { label: 'Which account did it go to?', accounts, people, value: undefined, onValueChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState<TransferTarget>()
    return (
      <div className="max-w-sm">
        <AccountField {...args} value={value} onValueChange={setValue} />
      </div>
    )
  },
})

/** Archived accounts are at the end: money may still have gone there. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/^Which account/))
    await userEvent.click(await screen.findByRole('option', { name: 'Shared Revolut Card' }))
    await expect(canvas.getByLabelText(/^Which account/)).toHaveTextContent('Shared Revolut Card')
  },
})

export const WithOutside = meta.story({
  args: { outside: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/^Which account/))
    await screen.findByRole('option', { name: 'Own account that is not in Moneta' })
  },
})
export const Wrong = meta.story({ args: { error: 'Choose the account on the other side.' } })
