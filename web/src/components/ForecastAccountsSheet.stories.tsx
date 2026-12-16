import { expect, fn, screen, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { ForecastAccountsSheet } from '@/components/ForecastAccountsSheet'

const NAMES = ['', 'Anna Swedbank Checking', 'Jānis Cash', 'Shared Revolut Card']

const meta = preview.meta({
  title: 'Blocks/ForecastAccountsSheet',
  component: ForecastAccountsSheet,
  parameters: { docs: { story: { inline: false, height: '600px' } } },
  args: {
    open: true,
    onClose: fn(),
    accounts: [
      { id: 1, balance: 1240_55, counted: true },
      { id: 2, balance: 80_00, counted: true },
      { id: 3, balance: 318_90, counted: false },
    ],
    accountOf: (id) => NAMES[id],
    onCount: fn(() => Promise.resolve()),
  },
})

/** Each switch saves at once. */
export const Default = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('switch', { name: /^Jānis Cash/ }))
    await waitFor(() => expect(args.onCount).toHaveBeenCalledWith(2, false))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const Refused = meta.story({
  args: { onCount: () => Promise.reject(new Error('Moneta could not save this. Try again.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('switch', { name: /^Jānis Cash/ }))
    await screen.findByText('Moneta could not save this. Try again.')
    await expect(screen.getByRole('switch', { name: /^Jānis Cash/ })).toBeChecked()
  },
})
