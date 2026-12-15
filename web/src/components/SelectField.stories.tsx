import { useState } from 'react'
import { expect, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { AccountIcon } from '@/components/Mark'
import { type Option, SelectField } from '@/components/SelectField'

const types: Option<string>[] = [
  { value: 'checking', label: 'Checking', icon: <AccountIcon type="checking" /> },
  { value: 'savings', label: 'Savings', icon: <AccountIcon type="savings" /> },
  { value: 'cash', label: 'Cash', icon: <AccountIcon type="cash" /> },
]

function Example({ start, ...props }: { start?: string; hint?: string; error?: string; compact?: boolean }) {
  const [value, setValue] = useState(start)
  return (
    <div className="max-w-sm">
      <SelectField
        label="Type"
        placeholder="Choose a type"
        options={types}
        value={value}
        onValueChange={setValue}
        {...props}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Components/SelectField',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '280px' } } },
})

export const Empty = meta.story({ args: { hint: 'It decides how money that moves is counted.' } })
export const Chosen = meta.story({ args: { start: 'savings' } })
export const WithProblem = meta.story({ args: { error: 'Choose a type.' } })

/** For the head of a table. */
export const Compact = meta.story({ args: { start: 'savings', compact: true } })

export const Open = meta.story({
  args: { start: 'savings' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Type'))
    await screen.findByRole('listbox')
  },
})

export const WithTheKeyboard = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.tab()
    await userEvent.keyboard('{Enter}')
    await screen.findByRole('listbox')
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'Type' })).toHaveFocus())
    await userEvent.keyboard('cas{ArrowDown}{Enter}')
    await expect(await canvas.findByText('Cash')).toBeVisible()
    // Also while it closes, the list has a name.
    for (const list of screen.queryAllByRole('listbox')) await expect(list).toHaveAccessibleName('Type')
  },
})
