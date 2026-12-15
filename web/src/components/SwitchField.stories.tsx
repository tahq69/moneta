import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { SwitchField } from '@/components/SwitchField'

const meta = preview.meta({
  title: 'Components/SwitchField',
  component: SwitchField,
  args: { label: 'Can log in', hint: 'Sees and changes the whole budget.', checked: false, onCheckedChange: () => {} },
  render: function Render(args) {
    const [checked, setChecked] = useState(args.checked)
    return (
      <div className="max-w-sm">
        <SwitchField {...args} checked={checked} onCheckedChange={setChecked} />
      </div>
    )
  },
})

export const Off = meta.story()
export const On = meta.story({ args: { checked: true } })
export const Disabled = meta.story({
  args: { checked: true, disabled: true, hint: 'You cannot turn off your own login.' },
})

export const PressTheWords = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Can log in'))
    await expect(canvas.getByRole('switch')).toBeChecked()
  },
})
