import { expect, screen, waitFor, within } from 'storybook/test'

import { folders, releases } from '#.storybook/fakeComputer'
import { accounts } from '#.storybook/fakeHousehold'
import { MID_MONTH, series } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Dashboard',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1100px' } } },
  args: { path: '/', today: MID_MONTH },
})

const onPhone = { viewport: { value: 'phone' } }

/** Two weeks before payday: the ring is the money that is here, its open end is what is free. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByText('Free until payday')
    await canvas.findByRole('heading', { name: 'Needs your attention' })
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** From the days ahead back to the month: the ring turns, and the parts flow to their new places. */
export const TheMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'November 2026' }))
    await canvas.findByText('Spent')
    await canvas.findByRole('button', { name: 'See the payments' })
  },
})

/** A part of the ring shows what is in it, and only that. The page takes its colour. */
export const OnePart = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Debts €/ }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Internet/ })).not.toBeInTheDocument())
    await userEvent.click(canvas.getByRole('button', { name: /^Debts €/ }))
    await canvas.findByRole('button', { name: /^Internet/ })
    await userEvent.click(canvas.getByRole('button', { name: /^Housing €/ }))
    await canvas.findByText('33% of what is still to pay')
    await canvas.findByRole('button', { name: /^Electricity/ })
  },
})

/** The rest of the list is one press away. */
export const EverythingThatWaits = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Show \d+ more/ }))
    await canvas.findByRole('button', { name: 'Show less' })
  },
})

/** From a line to the page where people can do something about it. */
export const ToUnsortedPayments = meta.story({
  play: async ({ canvas, userEvent }) => {
    const more = await canvas.findByRole('button', { name: /^Show \d+ more/ })
    await userEvent.click(more)
    await userEvent.click(canvas.getByRole('button', { name: /no category yet/ }))
    await screen.findByRole('heading', { name: 'Transactions' })
  },
})

/** An account that will not last. It is the first thing that people see. */
export const BelowZeroSoon = meta.story({
  args: { accounts: accounts.map((a) => (a.id === 1 ? { ...a, balance: 180_00 } : a)) },
  play: async ({ canvas }) => {
    await canvas.findByText(/goes below zero on/)
  },
})

/** More is to pay than there is money: the ring is closed, and the text is red. */
export const NotEnough = meta.story({
  args: { accounts: accounts.map((a) => ({ ...a, balance: Math.min(a.balance, 60_00) })) },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText('Not enough for everything')).toBeVisible()
  },
})
export const NotEnoughOnPhone = meta.story({ args: NotEnough.input.args, globals: onPhone })

/** Nobody said when the salary comes, and no income is known: the end of the month is the line. */
export const NoPayday = meta.story({
  args: { series: series.filter((s) => s.kind !== 'in') },
  play: async ({ canvas }) => {
    await canvas.findByText('Free until the month ends')
  },
})

/** No recurring payments yet: only the month, and a way to say what comes. */
export const NothingRecurring = meta.story({
  args: { series: [] },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Choose recurring payments' })
    await canvas.findByText('Spent')
  },
})

/** No debts and no savings: their places are gone. */
export const OnlyEveryday = meta.story({
  args: { debts: [], accounts: accounts.filter((a) => a.type === 'checking' || a.type === 'cash') },
})

/** The first day. */
export const NothingImported = meta.story({
  args: { accounts: [], transactions: [], debts: [], series: [], batches: [] },
  play: async ({ canvas }) => {
    await canvas.findByRole('button', { name: 'Import a statement' })
  },
})
export const NothingImportedOnPhone = meta.story({ args: NothingImported.input.args, globals: onPhone })

/** The first time after an update. "Show me" opens the page of what is new. */
export const AfterAnUpdate = meta.story({
  args: { news: releases.slice(0, 1) },
  play: async ({ canvas, userEvent }) => {
    const sheet = within(await screen.findByRole('dialog', { name: 'Moneta is now 0.3.0' }))
    await userEvent.click(sheet.getByRole('button', { name: 'Got it' }))
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
    await canvas.findByText('Free until payday')
  },
})

/** The USB stick is in a drawer. */
export const NoBackups = meta.story({
  args: { folder: { ...folders[1], missing: true } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^The folder for backups cannot be reached/ }))
    await canvas.findByRole('heading', { name: 'Where they are kept' })
  },
})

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
