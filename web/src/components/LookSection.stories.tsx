import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { fails } from '#.storybook/fakeApi'
import { LookSection } from '@/components/LookSection'

const meta = preview.meta({
  title: 'Blocks/LookSection',
  component: LookSection,
  parameters: { docs: { story: { inline: false, height: '420px' } } },
})

export const Chosen = meta.story()

export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const NotSaved = meta.story({
  parameters: { api: { 'PATCH /api/profile': fails('Something went wrong.', 500) } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('combobox', { name: /Theme/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Dark' }))
    await screen.findByText('Your choice was not saved. Please try again.')
  },
})

/** "Do not show" takes the group "Used lately" out of every list of categories. */
export const NoRecentCategories = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('combobox', { name: /Categories used lately/ }))
    await userEvent.click(await screen.findByRole('option', { name: 'Do not show' }))
    await canvas.findByText('Do not show')
  },
})
