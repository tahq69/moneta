import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { CategoryIcon } from '@/components/Mark'
import { RadioGrid } from '@/components/RadioGrid'
import { CATEGORY_ICON_NAMES } from '@/lib/categoryIcons'

const colors = ['Blue', 'Orange', 'Turquoise', 'Yellow', 'Pink', 'Green', 'Violet', 'Red']

const meta = preview.meta({ title: 'Components/RadioGrid', component: RadioGrid })

/** One stop for the tab key; the arrows choose. */
export const Colours = meta.story({
  render: function Render() {
    const [value, setValue] = useState(3)
    return (
      <div className="max-w-sm">
        <RadioGrid
          label="Colour"
          options={colors.map((name, i) => ({
            value: i + 1,
            name,
            picture: <span aria-hidden className="size-7 rounded-full" style={{ background: `var(--series-${i + 1})` }} />,
          }))}
          value={value}
          onValueChange={setValue}
        />
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await expect(canvas.getByRole('radio', { name: 'Turquoise' })).toHaveFocus()
    await userEvent.keyboard('{ArrowRight}')
    await expect(canvas.getByRole('radio', { name: 'Yellow' })).toBeChecked()
  },
})

export const Pictures = meta.story({
  render: function Render() {
    const [value, setValue] = useState(CATEGORY_ICON_NAMES[0])
    return (
      <div className="max-w-sm">
        <RadioGrid
          label="Picture"
          options={CATEGORY_ICON_NAMES.map((name) => ({ value: name, name, picture: <CategoryIcon icon={name} /> }))}
          value={value}
          onValueChange={setValue}
        />
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: 'car' }))
    await expect(canvas.getByRole('radio', { name: 'car' })).toBeChecked()
  },
})
