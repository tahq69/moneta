import { expect, screen, waitFor, within } from 'storybook/test'

import { MID_MONTH } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Recurring payment',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1100px' } } },
  args: { path: '/recurring/1', today: MID_MONTH },
})

const onPhone = { viewport: { value: 'phone' } }

/** What it costs, when it comes next, and every payment of it. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Rent' })
    await canvas.findByText('10 Dec 2026')
    await canvas.findByText('€25.00 more than before')
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** The line is the old price: the last one was more. */
export const AnotherPrice = meta.story({
  args: { path: '/recurring/6' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Expect the new amount' }))
    await canvas.findByText('Expected: €30.00')
  },
})
export const AnotherPriceOnPhone = meta.story({ args: { path: '/recurring/5', today: undefined }, globals: onPhone })

/** It should be here by now. */
export const Late = meta.story({
  args: { path: '/recurring/12' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('The one of 8 Nov 2026 is not here yet')
    await userEvent.click(canvas.getByRole('button', { name: 'Not this time' }))
    await screen.findByText('Music school of Mia: Moneta waits for the next one.')
    await waitFor(() => expect(canvas.queryByText('The one of 8 Nov 2026 is not here yet')).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByText('The one of 8 Nov 2026 is not here yet')
  },
})

/** Another amount each time: no note about every bill. */
export const Varies = meta.story({ args: { path: '/recurring/2' } })

/** A month without it is in the list too. */
export const WithAGap = meta.story({
  args: { path: '/recurring/7' },
  play: async ({ canvas }) => {
    await canvas.findByText('Nothing came')
  },
})
export const EveryThreeMonths = meta.story({ args: { path: '/recurring/8' } })
export const OnceAYear = meta.story({ args: { path: '/recurring/9' } })

/** Money that comes in, and the day the month begins with. */
export const Income = meta.story({
  args: { path: '/recurring/13' },
  play: async ({ canvas }) => {
    await canvas.findByText('This is your payday')
  },
})

/** Between own accounts. */
export const Transfer = meta.story({ args: { path: '/recurring/16' } })

/** Nothing came for months. */
export const Stopped = meta.story({
  args: { path: '/recurring/10' },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Nothing came since 12 Aug 2026')
    await userEvent.click(canvas.getByRole('button', { name: 'Yes, it has ended' }))
    await canvas.findByText('Ended 12 Aug 2026')
  },
})
export const Ended = meta.story({ args: { path: '/recurring/17' } })

/** The internet got a new name: each name has its own rule. */
export const HowItIsFound = meta.story({
  args: { path: '/recurring/4' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'How Moneta finds it' }))
    await canvas.findByRole('button', { name: /QN Telecom/ })
    await userEvent.click(canvas.getByRole('button', { name: /Quick Net/ }))
    await screen.findByText('Belong to the recurring payment')
  },
})
export const HowItIsFoundOnPhone = meta.story({
  args: { path: '/recurring/4' },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'How Moneta finds it' }))
    await canvas.findByRole('button', { name: /QN Telecom/ })
  },
})

/** Without the rule its payments can leave too. */
export const DeleteARule = meta.story({
  args: { path: '/recurring/4' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'How Moneta finds it' }))
    await userEvent.click(await canvas.findByRole('button', { name: /QN Telecom/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete, remove its payments' }))
    await screen.findByText('The rule is deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /QN Telecom/ })).not.toBeInTheDocument())
  },
})

/** Made by hand: its first payment is still to come. */
export const NoPayments = meta.story({
  args: {
    path: '/recurring/30',
    series: [{ id: 30, name: 'Magazine', kind: 'out', every: 'month', next: '2026-12-01', amount: 6_50, varies: false, account: 1 }],
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('No payment of it is here yet')
    await userEvent.click(canvas.getByRole('button', { name: 'How Moneta finds it' }))
    await canvas.findByText(/^Nothing finds its payments yet/)
  },
})

export const Change = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change' }))
    const sheet = within(await screen.findByRole('dialog'))
    const name = sheet.getByLabelText('Name')
    await userEvent.clear(name)
    await userEvent.type(name, 'The flat')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByRole('heading', { name: 'The flat' })
  },
})

/** Its payments stay, and it can come back. */
export const DeleteAndUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await screen.findByText('“Rent” is deleted.')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: /^Rent/ })
  },
})

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({ args: { error: 'Moneta is not running. Start it again.' } })
export const InLatvian = meta.story({ args: { path: '/recurring/6' }, globals: { language: 'lv' } })
export const InRussian = meta.story({ args: { path: '/recurring/12' }, globals: { language: 'ru' } })
