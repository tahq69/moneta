import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { YearPicker } from '@/components/YearPicker'

const meta = preview.meta({
  title: 'Components/YearPicker',
  component: YearPicker,
  args: { value: 2026, years: [2026, 2023, 2025], onValueChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <YearPicker {...args} value={value} onValueChange={setValue} />
  },
})

/** The arrows jump over years without anything to show. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole('button', { name: 'Year after' })).toBeDisabled()
    await userEvent.click(canvas.getByRole('button', { name: 'Year before' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Year before' }))
    await canvas.findByText('2023')
    await expect(canvas.getByRole('button', { name: 'Year before' })).toBeDisabled()
  },
})

export const OneYear = meta.story({ args: { years: [2026] } })
