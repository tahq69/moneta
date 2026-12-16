import { expect, fn, screen, waitFor } from 'storybook/test'

import { olderPayments, series } from '#.storybook/fakeSeries'
import { payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { SeriesPaymentSheet } from '@/components/SeriesPaymentSheet'
import type { SeriesGuess } from '@/lib/recurring'

const of = (who: string) => transactions.find((x) => x.who === who)!
const mobile: SeriesGuess = {
  payments: [...olderPayments, ...transactions]
    .filter((x) => x.who === 'Northern Mobile')
    .map(({ date, amount }) => ({ date, amount: Math.abs(amount) })),
  pattern: { every: 'month', next: '2026-12-24', amount: 14_50, varies: true },
  looksFor: '“Northern Mobile”',
}
const first: SeriesGuess = { payments: [{ date: '2026-11-21', amount: 22_00 }], looksFor: '“Cinema Riverside”' }

const meta = preview.meta({
  title: 'Blocks/SeriesPaymentSheet',
  component: SeriesPaymentSheet,
  parameters: { docs: { story: { inline: false, height: '960px' } } },
  args: {
    open: true,
    onClose: fn(),
    transaction: of('Northern Mobile'),
    account: 'Jānis SEB Checking',
    series,
    onGuess: () => Promise.resolve(mobile),
    onSave: fn(() => Promise.resolve()),
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** There are others like it: how often, when and how much is filled in already. */
export const NewOne = meta.story({
  play: async ({ args, userEvent }) => {
    await screen.findByText('Moneta found 6 more payments like it.')
    const name = screen.getByLabelText('Name')
    await expect(name).toHaveValue('Northern Mobile')
    await userEvent.clear(name)
    await userEvent.type(name, 'Phone')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    const fields = { name: 'Phone', kind: 'out', every: 'month', next: '2026-12-24', amount: 14_50, varies: true, account: 4 }
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(fields, true))
  },
})
export const NewOneOnPhone = meta.story({ globals: onPhone })

/** The shop has a new name: the payment joins one that is known. */
export const JoinsAnother = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByLabelText('Which one is it?'))
    await userEvent.click(await screen.findByRole('option', { name: 'Internet' }))
    await userEvent.click(screen.getByRole('switch', { name: 'Find the others by itself' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(4, false))
  },
})

/** Nothing to learn from yet. */
export const TheFirstOne = meta.story({
  args: { transaction: of('Cinema Riverside'), onGuess: () => Promise.resolve(first) },
  play: async () => {
    await screen.findByText(/^It is the first one like it/)
  },
})

/** It is one of a recurring payment already. */
export const ChangeWhich = meta.story({
  args: {
    transaction: of('Quick Net'),
    account: 'Anna Swedbank Checking',
    onGuess: () => Promise.resolve({ ...first, looksFor: '“Quick Net”' }),
  },
  play: async () => {
    await expect(await screen.findByLabelText('Which one is it?')).toHaveTextContent('Internet')
    await expect(screen.getByRole('switch', { name: 'Find the others by itself' })).not.toBeChecked()
  },
})

/** Money to the own savings every month. */
export const Transfer = meta.story({
  args: {
    transaction: { ...payment(201), series: undefined },
    account: 'Anna Swedbank Checking',
    onGuess: () => Promise.resolve({ ...first, looksFor: '“To savings, car”' }),
  },
})
export const Waiting = meta.story({ args: { onGuess: () => new Promise(() => {}) } })
export const Failed = meta.story({
  args: { onGuess: () => Promise.reject(new Error('Moneta is not running. Start it again.')) },
  play: async () => {
    await screen.findByText('Moneta is not running. Start it again.')
  },
})
