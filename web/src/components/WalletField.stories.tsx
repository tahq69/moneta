import { useState } from 'react'
import { expect, screen } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { WalletField } from '@/components/WalletField'
import { walletsOf } from '@/lib/cash'

const anna = { ...accounts.find((a) => a.type === 'cash')!, id: 20, owner: 1 }

const meta = preview.meta({
  title: 'Components/WalletField',
  component: WalletField,
  parameters: { docs: { story: { inline: false, height: '260px' } } },
  args: { wallets: walletsOf([...accounts, anna], people), people, value: 20, onValueChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-sm">
        <WalletField {...args} value={value} onValueChange={setValue} />
      </div>
    )
  },
})

export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Whose cash?'))
    await userEvent.click(await screen.findByRole('option', { name: 'Jānis Cash' }))
    await expect(canvas.getByLabelText('Whose cash?')).toHaveTextContent('Jānis Cash')
  },
})
