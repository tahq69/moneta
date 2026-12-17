import { expect, screen, waitFor, within } from 'storybook/test'

import { category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and the payments and tags are there too.
const meta = preview.meta({
  title: 'Pages/Tag report',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1100px' } } },
  args: { path: '/reports/tags/1' },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { level: 3 })
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** "How much did the vacation cost?" What came back is taken off, and money that only moved is not counted. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Vacation 2026' })
    const ring = within(canvas.getByRole('region', { name: 'What it was spent on' }))
    await ring.findByText('€1,959.18')
    await ring.findByText('€2,059.18 spent, €100.00 came back')
    await canvas.findByRole('button', { name: /^Revolut transfer, not counted/ })
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** A part of the ring changes the months and the list too. */
export const OneCategory = meta.story({
  play: async ({ canvas, userEvent }) => {
    const ring = within(await canvas.findByRole('region', { name: 'What it was spent on' }))
    await userEvent.click(ring.getByRole('button', { name: /^Groceries/ }))
    await canvas.findByRole('heading', { name: 'Groceries' })
    await expect(canvas.getAllByRole('button', { name: /^Mercado Sol/ })).toHaveLength(2)
    await expect(canvas.queryByRole('button', { name: /^Villa Olive/ })).not.toBeInTheDocument()
    await canvas.findByRole('button', { name: 'July 2026: €100.13' })
  },
})

/** And a month changes the ring and the list. */
export const OneMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^June 2026: / }))
    await canvas.findByRole('heading', { name: 'June 2026' })
    const ring = within(canvas.getByRole('region', { name: 'What it was spent on' }))
    await ring.findByText('€134.90')
    await userEvent.click(canvas.getByRole('button', { name: 'Show everything' }))
    await canvas.findByRole('heading', { name: 'Payments' })
  },
})

/** What goes on for years is asked about year by year. Debts are a part of it. */
export const OneYear = meta.story({
  args: { path: '/reports/tags/2' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: '2025' }))
    await waitFor(() => expect(canvas.getByRole('button', { name: '2025' })).toHaveAttribute('aria-pressed', 'true'))
    await expect(canvas.queryByRole('button', { name: /^January 2026: / })).not.toBeInTheDocument()
  },
})
export const ForYears = meta.story({ args: { path: '/reports/tags/2' } })
export const ForYearsOnPhone = meta.story({ args: { path: '/reports/tags/2' }, globals: onPhone })

/** Only the days of the trip itself. */
export const OtherDays = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Other days' }))
    await canvas.findByRole('button', { name: /^From/ })
    await canvas.findByRole('button', { name: /^To/ })
  },
})
export const OtherDaysOnPhone = meta.story({ args: { path: '/reports/tags/1?period=2026-07-03..2026-07-16' }, globals: onPhone })

/** Nothing happened in these days: the choice of the time stays. */
export const NothingThen = meta.story({
  args: { path: '/reports/tags/1?period=2026-01-01..2026-01-31' },
  play: async ({ canvas }) => {
    await canvas.findByText('Nothing with this tag then.')
  },
})

/** One category in one month, opened from its address. */
export const FromAnAddress = meta.story({
  args: { path: `/reports/tags/1?month=2026-07&category=${category('Entertainment')}` },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'July 2026 · Entertainment' })
  },
})

export const NoPaymentsYet = meta.story({
  args: { path: '/reports/tags/6' },
  play: async ({ canvas }) => {
    await canvas.findByText('No payment has this tag yet')
  },
})
export const InTheArchive = meta.story({ args: { path: '/reports/tags/5' } })

export const Rename = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change the tag' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Tag' }))
    await userEvent.clear(sheet.getByLabelText('Name'))
    await userEvent.type(sheet.getByLabelText('Name'), 'Two weeks in the sun')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('heading', { name: 'Two weeks in the sun' })
  },
})

/** A payment opens in the list of payments, among the others of that month with the tag. */
export const OpenAPayment = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Aquapark Azul/ }))
    await canvas.findByText('With the tag “Vacation 2026”')
    await canvas.findByRole('button', { name: 'Aquapark Azul' })
  },
})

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
