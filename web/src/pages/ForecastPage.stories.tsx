import { expect, screen, waitFor, within } from 'storybook/test'

import { accounts } from '#.storybook/fakeHousehold'
import { MID_MONTH, series } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Look ahead',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1100px' } } },
  args: { path: '/forecast', today: MID_MONTH },
})

const onPhone = { viewport: { value: 'phone' } }

/** A month ahead, with the least there will be. One account is already below zero. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByText(/^Payday is on 3 Dec 2026, in 15 days/)
    await canvas.findByRole('heading', { name: 'December 2026' })
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** Further ahead: the line draws itself together, and the list gets its months. */
export const NinetyDays = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: '90 days' }))
    await canvas.findByRole('heading', { name: 'February 2027' })
    await expect(canvas.getByRole('slider', { name: 'How much money there will be' })).toHaveAttribute('max', '90')
  },
})

/** Only what happens on one account, in the colour of its owner. */
export const OneAccount = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Jānis SEB/ }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Rent/ })).not.toBeInTheDocument())
    await canvas.findByRole('button', { name: /^Salary of Jānis/ })
  },
})

/** Money that is for something else stays out of every sum. */
export const ChooseAccounts = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose which accounts count' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Choose which accounts count' }))
    const card = sheet.getByRole('switch', { name: /Revolut/ })
    await userEvent.click(card)
    await waitFor(() => expect(card).toBeEnabled())
    await expect(card).not.toBeChecked()
    await userEvent.keyboard('{Escape}')
    await canvas.findByText('not counted')
  },
})

/** Saving did not work: the switch goes back and says why. */
export const CouldNotSave = meta.story({
  args: { refuse: 'Moneta could not save this. Try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Choose which accounts count' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Choose which accounts count' }))
    await userEvent.click(sheet.getByRole('switch', { name: /Revolut/ }))
    await sheet.findByText('Moneta could not save this. Try again.')
    await expect(sheet.getByRole('switch', { name: /Revolut/ })).toBeChecked()
  },
})

/** There is not enough for all of it: the line goes below zero, and turns red there. */
export const NotEnough = meta.story({
  args: { accounts: accounts.map((a) => ({ ...a, balance: Math.min(a.balance, 60_00) })) },
})
export const NotEnoughOnPhone = meta.story({ args: NotEnough.input.args, globals: onPhone })

/** No income is known. */
export const NoPayday = meta.story({
  args: { series: series.filter((s) => s.kind !== 'in') },
  play: async ({ canvas }) => {
    await canvas.findByText(/^Counted to the end of the month/)
  },
})

/** Moneta knows nothing about the days ahead. */
export const NothingRecurring = meta.story({
  args: { series: [] },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Choose recurring payments' })
  },
})
export const NothingRecurringOnPhone = meta.story({ args: NothingRecurring.input.args, globals: onPhone })

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({
  args: { error: 'Moneta is not running. Start it again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByText('Free until payday')
  },
})

export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussianOnPhone = meta.story({ globals: { language: 'ru', ...onPhone } })
