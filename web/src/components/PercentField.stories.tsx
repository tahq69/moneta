import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { PercentField } from '@/components/PercentField'

const meta = preview.meta({
  title: 'Components/PercentField',
  component: PercentField,
  args: { label: 'Interest rate a year, %', hint: 'Leave it empty when there is no interest.', value: 0, onValueChange: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-sm">
        <PercentField
          {...args}
          value={value}
          onValueChange={(next) => {
            setValue(next)
            args.onValueChange(next)
          }}
        />
      </div>
    )
  },
})

export const Empty = meta.story()
export const Filled = meta.story({ args: { value: 1290 } })

/** With a point or a comma, with or without the sign. */
export const TidiesUp = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByLabelText('Interest rate a year, %')
    await userEvent.type(field, '5,90 %')
    await expect(args.onValueChange).toHaveBeenLastCalledWith(590)
    await userEvent.tab()
    await expect(field).toHaveValue('5.9')
  },
})

export const NotARate = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Interest rate a year, %'), 'high')
    await expect(await canvas.findByRole('alert')).toHaveTextContent('Write a rate, for example 12.9%.')
  },
})
