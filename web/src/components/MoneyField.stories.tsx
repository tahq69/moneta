import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { MoneyField } from '@/components/MoneyField'

const meta = preview.meta({
  title: 'Components/MoneyField',
  component: MoneyField,
  args: { label: 'Balance at the start', value: 0, onValueChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-sm">
        <MoneyField {...args} value={value} onValueChange={setValue} />
      </div>
    )
  },
})

export const Empty = meta.story({ args: { hint: 'Leave it empty if you do not know.' } })
export const Filled = meta.story({ args: { value: 1234_56 } })
export const BelowZero = meta.story({ args: { value: -35_20 } })

/** Any usual way of writing is fine. */
export const TidiesUp = meta.story({
  play: async ({ canvas, userEvent }) => {
    const field = canvas.getByLabelText('Balance at the start')
    await userEvent.type(field, '1 234,5')
    await userEvent.tab()
    await expect(field).toHaveValue('1234.50')
  },
})

export const NotAnAmount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Balance at the start'), 'a lot')
    await canvas.findByRole('alert')
  },
})
