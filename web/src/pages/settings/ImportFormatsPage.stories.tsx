import { expect, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Statement formats',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '760px' } } },
  args: { path: '/settings/import-profiles' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /Harbour Bank/ })
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** A ready format that was changed here, while Moneta brought a newer one. */
export const TakeNewer = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Revolut/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Use the newer version' }))
    await screen.findByText('“Revolut” is as it came with Moneta.')
    await waitFor(() => expect(canvas.queryByText('There is a newer version')).not.toBeInTheDocument())
  },
})

export const Delete = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /Harbour Bank/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    await screen.findByRole('alertdialog', { name: 'Delete the format “Harbour Bank”?' })
    await userEvent.click(screen.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /Harbour Bank/ })).not.toBeInTheDocument())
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
