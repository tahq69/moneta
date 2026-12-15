import { useState } from 'react'
import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { FormSheet, SheetForm } from '@/components/FormSheet'
import { TextField } from '@/components/TextField'

function Example({ onSubmit }: { onSubmit: () => Promise<unknown> }) {
  const [name, setName] = useState('Holidays')
  return (
    <FormSheet open onClose={() => {}} title="Savings pot">
      <SheetForm onSubmit={onSubmit} submit="Save">
        <TextField label="Name" value={name} onValueChange={setName} />
      </SheetForm>
    </FormSheet>
  )
}

const meta = preview.meta({
  title: 'Components/FormSheet',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '480px' } } },
  args: { onSubmit: () => Promise.resolve() },
})

export const FromTheSide = meta.story()
export const FromTheBottomOnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Saving = meta.story({
  args: { onSubmit: () => new Promise(() => {}) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
  },
})

export const NotSaved = meta.story({
  args: { onSubmit: () => Promise.reject(new Error('There is already a pot with this name. Choose another one.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
  },
})
