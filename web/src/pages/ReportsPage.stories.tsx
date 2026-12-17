import { expect, within } from 'storybook/test'

import { quietYear } from '#.storybook/fakeSavings'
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

/** The tax refund, a row for each year: how much could come back, and what Moneta has to ask. */
export const TaxRefund = meta.story({
  play: async ({ canvas, userEvent }) => {
    const part = within(await canvas.findByRole('region', { name: 'Tax refund' }))
    await part.findByRole('button', { name: /^2026.*so far/ })
    await userEvent.click(part.getByRole('button', { name: /^2025.*can be handed in now/ }))
    await canvas.findByText('The declaration for 2025 can be handed in now. There are three years for it.')
  },
})

export const Empty = meta.story({
  args: { tags: [], transactions: [], earlier: [], savings: [quietYear] },
  play: async ({ canvas }) => {
    await canvas.findByText('Nothing to show yet')
  },
})
export const EmptyOnPhone = Empty.extend({ globals: onPhone })

export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussianOnPhone = meta.story({ globals: { language: 'ru', ...onPhone } })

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
