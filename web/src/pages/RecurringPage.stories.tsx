import { expect, screen, waitFor, within } from 'storybook/test'

import { MID_MONTH } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Recurring',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1100px' } } },
  args: { path: '/recurring', today: MID_MONTH },
})

const onPhone = { viewport: { value: 'phone' } }

/** The middle of a month: what is still to pay comes first, and one of them is late. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Still to pay' })
    await canvas.findByText(/^Not here yet, expected 8 Nov/)
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** The last day: everything but one garage came, and another price was found. */
export const EndOfTheMonth = meta.story({ args: { today: undefined } })

/** What the next month brings. Its weeks push the old ones aside, the sums count, and the lines follow. */
export const NextMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Later month' }))
    await canvas.findByRole('button', { name: 'December 2026' })
    await canvas.findByRole('button', { name: /^Rent/ })
  },
})

/** A month that is over has no notes about today. */
export const EarlierMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Earlier month' }))
    await canvas.findByText('Everything is paid')
    await expect(canvas.queryByText(/look recurring/)).not.toBeInTheDocument()
  },
})

/** The list shows what is due on the day that was pressed. */
export const OneDay = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: / 2 November: .*Electricity/ }))
    await canvas.findByRole('button', { name: /^Electricity/ })
    await expect(canvas.queryByRole('button', { name: /^Rent/ })).not.toBeInTheDocument()
    await userEvent.click(canvas.getByRole('button', { name: 'Whole month' }))
    await canvas.findByRole('button', { name: /^Rent/ })
  },
})

/** The ticket costs more: the new amount is expected from now on. */
export const AnotherPrice = meta.story({
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText(/^Bus ticket: /)
    await userEvent.click(canvas.getByRole('button', { name: 'Expect the new amount' }))
    await screen.findByText('Bus ticket: the new amount is expected from now on.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: 'Expect the new amount' })).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: 'Expect the new amount' })
  },
})

/** Nothing came for months: it moves to those that ended. */
export const HasEnded = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Yes, it has ended' }))
    await userEvent.click(await canvas.findByRole('button', { name: '2 have ended' }))
    await canvas.findByRole('button', { name: /^Fit Club/ })
  },
})

/** What is not due in this month stays behind one line. */
export const OtherMonths = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /not due in this month$/ }))
    await canvas.findByRole('button', { name: /^Home insurance/ })
  },
})

/** Moneta asks about payments that look recurring. */
export const Suggestions = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^2 payments look recurring/ }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Are these recurring?' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Yes, add it : Northern Mobile' }))
    await screen.findByText('“Northern Mobile” is saved.')
    await userEvent.click(await sheet.findByRole('button', { name: 'No : Cloud Attic' }))
    await sheet.findByText('That was all')
  },
})
export const SuggestionsOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^2 payments look recurring/ }))
    await screen.findByRole('dialog', { name: 'Are these recurring?' })
  },
})

export const AddByHand = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Add a recurring payment' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Add a recurring payment' }))
    await userEvent.type(sheet.getByLabelText('Name'), 'Magazine')
    await userEvent.type(sheet.getByLabelText('Amount'), '6,50')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await screen.findByText('“Magazine” is saved.')
    await userEvent.click(await canvas.findByRole('button', { name: 'Later month' }))
    await canvas.findByRole('button', { name: /^Magazine/ })
  },
})

/** The first time: what Moneta found in the payments is where it begins. */
export const Start = meta.story({
  args: { series: [] },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('What do you pay every month?')
    await userEvent.click(await canvas.findByRole('button', { name: 'Yes, add it : Parkside Flats' }))
    await screen.findByText('“Parkside Flats” is saved.')
    await waitFor(() => expect(canvas.getByRole('button', { name: 'No : Northern Mobile' })).toBeEnabled())
    await userEvent.click(canvas.getByRole('button', { name: 'No : Northern Mobile' }))
    await userEvent.click(canvas.getByRole('button', { name: 'Show my month' }))
    await canvas.findByRole('button', { name: /^Parkside Flats/ })
    await canvas.findByText(/payments look recurring$/)
  },
})
export const StartOnPhone = meta.story({ args: { series: [] }, globals: onPhone })

/** Nothing was imported yet. */
export const Empty = meta.story({ args: { series: [], transactions: [], today: '2025-01-18' } })
export const EmptyOnPhone = meta.story({ args: Empty.input.args, globals: onPhone })

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({
  args: { error: 'Moneta is not running. Start it again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByRole('button', { name: /^Rent/ })
  },
})

/** The answer could not be saved. */
export const Refused = meta.story({
  args: { refuse: 'Moneta could not save. Try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Only this time' }))
    await screen.findByText('Moneta could not save. Try again.')
  },
})

export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussianOnPhone = meta.story({ globals: { language: 'ru', ...onPhone } })
