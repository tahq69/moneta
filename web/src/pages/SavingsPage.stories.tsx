import { expect, screen, waitFor } from 'storybook/test'

import { accounts } from '#.storybook/fakeHousehold'
import { quietYear, thinYear } from '#.storybook/fakeSavings'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Savings',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/savings' },
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByText('Saved in 2026')
    await canvas.findByText('3% of the income')
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** The same money that left one pot and came to another is no saving and no spending of it. */
export const OneMove = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Yes, one move' }))
    await screen.findByText('Now it is one move.')
    await canvas.findByText(/18 Nov 2026 · Moved between savings · through Anna Swedbank Checking/)
    // What was saved stays the same: both sides are gone from the sums.
    await canvas.findByText('3% of the income')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: 'Yes, one move' })
  },
})

/** The savings of one person: what came from the others is neither paid in nor taken out. */
export const OnePerson = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Mia' }))
    await canvas.findByText('Moved from other savings: €250.00')
    await expect(canvas.queryByText(/of the income$/)).not.toBeInTheDocument()
  },
})

export const OneMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^July 2026/ }))
    await canvas.findByText(/^2 Jul 2026 · Taken out/)
    await expect(canvas.queryByText(/Nov 2026 · Paid in/)).not.toBeInTheDocument()
  },
})

/** A pot filters everything: the balance, the year and the history. */
export const OnePot = meta.story({
  play: async ({ canvas, userEvent }) => {
    const pot = await canvas.findByRole('button', { name: /^Anna Swedbank Savings ·\sholidays.*2026: Paid in/ })
    await userEvent.click(pot)
    await expect(pot).toHaveAttribute('aria-pressed', 'true')
    await canvas.findByText('Moved to other savings: €250.00')
    await canvas.findByText('Taken from savings in 2026')
  },
})

/** A move that says nothing about saving can be left out. */
export const DoNotCount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click((await canvas.findAllByRole('button', { name: /Oct 2026 · Taken out/ }))[0])
    await userEvent.click(await screen.findByRole('switch', { name: 'Count as paid in or taken out' }))
    await screen.findByText('Now it does not count.')
    await waitFor(() => expect(screen.getByRole('switch')).not.toBeChecked())
  },
})

export const EarlierYear = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Year before' }))
    await canvas.findByText('Saved in 2025')
  },
})

export const MoreTakenOut = meta.story({ args: { savings: [thinYear] } })
export const QuietYear = meta.story({ args: { savings: [quietYear] } })
export const NoSavings = meta.story({ args: { accounts: accounts.filter((a) => a.type === 'checking') } })
export const Loading = meta.story({ args: { loading: true } })

export const Failed = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByText('In savings now')
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'Nothing was changed. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'No, two' }))
    await screen.findByText('Nothing was changed. Please try again.')
  },
})
