import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: every tag opens its report.
const meta = preview.meta({
  title: 'Pages/Reports',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '900px' } } },
  args: { path: '/reports' },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: /^Vacation 2026/ })
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** What the vacation cost is there at once; one press says on what. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Vacation 2026.*€1,959\.18$/ }))
    await canvas.findByRole('heading', { name: 'Vacation 2026' })
  },
})
export const Overview = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** Those that are over stay out of the way, until people ask. */
export const WithTheArchive = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByRole('button', { name: /^Vacation 2026/ })
    await expect(canvas.queryByRole('button', { name: /^Kitchen renovation/ })).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Show 1 from the archive' }))
    await canvas.findByRole('button', { name: /^Kitchen renovation/ })
  },
})

const nothing = meta.story({
  args: { tags: [] },
  play: async ({ canvas }) => {
    await canvas.findByText('Nothing to show yet')
  },
})
export const Empty = nothing
export const EmptyOnPhone = nothing.extend({ globals: onPhone })

export const InLatvian = meta.story({ globals: { locale: 'lv' } })
export const InRussianOnPhone = meta.story({ globals: { locale: 'ru', ...onPhone } })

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
