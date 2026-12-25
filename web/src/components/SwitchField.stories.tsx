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
  play: async ({ canvas }) => {
    await expect(getComputedStyle(canvas.getByRole('switch')).cursor).not.toBe('pointer')
    await expect(getComputedStyle(canvas.getByText('Can log in')).cursor).not.toBe('pointer')
  },
})

export const PressTheWords = meta.story({
  play: async ({ canvas, userEvent }) => {
    // What can be pressed shows a hand, also the words that press it.
    await expect(getComputedStyle(canvas.getByRole('switch')).cursor).toBe('pointer')
    await expect(getComputedStyle(canvas.getByText('Can log in')).cursor).toBe('pointer')
    await userEvent.click(canvas.getByText('Can log in'))
    await expect(canvas.getByRole('switch')).toBeChecked()
  },
})
