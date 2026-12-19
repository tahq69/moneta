import { useState } from 'react'
import { expect, screen, waitFor } from 'storybook/test'

import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { CategoryField } from '@/components/CategoryField'
import type { CategoryChoice } from '@/components/CategoryPicker'

type Props = { start?: CategoryChoice; hint?: string; error?: string; compact?: boolean; filter?: boolean }

function Example({ start, ...props }: Props) {
  const [value, setValue] = useState(start)
  return (
    <div className="max-w-sm">
      <CategoryField
        label="Category"
        placeholder="Choose a category"
        categories={categories}
        value={value}
        onValueChange={setValue}
        {...props}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Components/CategoryField',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '560px' } } },
})

export const Empty = meta.story()
export const Chosen = meta.story({ args: { start: category('Fuel'), hint: 'Chosen by hand.' } })
export const WithProblem = meta.story({ args: { error: 'Choose a category.' } })

/** Beside other filters: only its own name. What it is a part of shows when the mouse rests on it. */
export const Compact = meta.story({
  args: { start: category('Subscriptions'), compact: true, filter: true },
  render: (args) => (
    <div className="w-48">
      <Example {...args} />
    </div>
  ),
})

export const Choose = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/^Category/))
    await userEvent.click(await screen.findByRole('option', { name: 'Housing › Utilities' }))
    await expect(await canvas.findByText('Housing › Utilities')).toBeVisible()
    // The accessibility check must not judge a list that is still closing.
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  },
})

export const WithTheKeyboard = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search categories' }), 'gift{Enter}')
    await expect(await canvas.findByText('Gifts')).toBeVisible()
  },
})
