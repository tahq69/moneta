import { useState } from 'react'
import { expect, fn, screen } from 'storybook/test'

import { series } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { SeriesField } from '@/components/SeriesField'

const meta = preview.meta({
  title: 'Components/SeriesField',
  component: SeriesField,
  parameters: { docs: { story: { inline: false, height: '420px' } } },
  args: { label: 'Which one is it?', series, value: 4, onValueChange: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-sm">
        <SeriesField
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

/** A new one comes first, those that ended come last. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Which one is it?'))
    const options = await screen.findAllByRole('option')
    await expect(options[0]).toHaveTextContent('A new one')
    await expect(options.at(-1)).toHaveTextContent('Swimming lessons')
    await userEvent.click(screen.getByRole('option', { name: 'Rent' }))
    await expect(args.onValueChange).toHaveBeenCalledWith(1)
  },
})
export const NothingChosen = meta.story({ args: { value: undefined, error: 'Choose one' } })
