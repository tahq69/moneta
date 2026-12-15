import { screen } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and Accounts is there too.
const meta = preview.meta({
  title: 'Pages/Members',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '700px' } } },
  args: { path: '/settings/members' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /Add a person/ })
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const OnlyYou = meta.story({ args: { people: people.slice(0, 1), accounts: accounts.slice(0, 1) } })

export const AddAChild = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Add a person/ }))
    await userEvent.type(await screen.findByLabelText('Name'), 'Emīls')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('button', { name: /Emīls/ })
  },
})

export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas }) => {
    await canvas.findByRole('status', { name: 'Loading…' })
  },
})

export const NotLoaded = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas }) => {
    await canvas.findByRole('alert')
  },
})
