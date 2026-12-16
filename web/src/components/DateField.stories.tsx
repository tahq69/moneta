import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { DateField } from '@/components/DateField'

const meta = preview.meta({
  title: 'Components/DateField',
  component: DateField,
  parameters: { docs: { story: { inline: false, height: '480px' } } },
  args: { label: 'On which day', value: '2026-11-30', onValueChange: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-xs">
        <DateField
          {...args}
          value={value}
          onValueChange={(date) => {
            setValue(date)
            args.onValueChange(date)
          }}
        />
      </div>
    )
  },
})

export const Closed = meta.story({ args: { hint: 'The day of the last statement.' } })

/** The calendar opens at the chosen day and closes with the next one. */
export const Choose = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'On which day 30 Nov 2026' }))
    await userEvent.click(await screen.findByRole('button', { name: /\b5 November 2026|November 5th, 2026/ }))
    await expect(args.onValueChange).toHaveBeenCalledWith('2026-11-05')
    await canvas.findByText('5 Nov 2026')
    await waitFor(() => expect(screen.queryByRole('grid')).not.toBeInTheDocument())
  },
})

/** Days after the last one cannot be chosen. */
export const Open = meta.story({
  args: { value: '2026-11-18', last: '2026-11-20' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await expect(await screen.findByRole('button', { name: /21 November 2026|November 21st, 2026/ })).toBeDisabled()
  },
})

/** Weeks begin on Monday, and the days speak the language of the page. */
export const InLatvian = meta.story({
  globals: { language: 'lv' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await screen.findByRole('grid')
  },
})
