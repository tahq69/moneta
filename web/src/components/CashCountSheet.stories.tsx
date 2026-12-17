import { expect, fn, screen, waitFor } from 'storybook/test'

import { accounts as family, people } from '#.storybook/fakeHousehold'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { CashCountSheet } from '@/components/CashCountSheet'

const JANIS = 5
const TODAY = '2026-11-30'

const meta = preview.meta({
  title: 'Blocks/CashCountSheet',
  component: CashCountSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    accounts: family,
    people,
    categories,
    recent: [category('Groceries')],
    today: TODAY,
    notRecorded: { out: category('Cash, not recorded'), in: category('Other income') },
    onSave: fn(() => Promise.resolve()),
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** Nobody remembers every coffee: what is missing becomes one line. */
export const SomethingIsMissing = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '55')
    await screen.findByText('€25.00 is not written down')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({ account: JANIS, date: TODAY, amount: 55_00, category: category('Cash, not recorded') }),
    )
  },
})
export const SomethingIsMissingOnPhone = meta.story({
  globals: onPhone,
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '55')
    await screen.findByText('€25.00 is not written down')
  },
})

export const ItMatches = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '80')
    await screen.findByText('It matches')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ account: JANIS, date: TODAY, amount: 80_00 }))
  },
})

/** Usually the statement with the withdrawal is not here yet. Then nothing counts as income. */
export const MoreThanExpected = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '130')
    await screen.findByText('€50.00 more than Moneta knew of')
    await expect(screen.getByRole('radio', { name: /^From one of our accounts/ })).toBeChecked()
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({ account: JANIS, date: TODAY, amount: 130_00, category: undefined }),
    )
  },
})
export const SomebodyGaveIt = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '100')
    await userEvent.click(await screen.findByRole('radio', { name: /^We got it from someone/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ category: category('Other income') })))
  },
})

/** Nothing typed is not the same as nothing there. */
export const NothingTyped = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText(/If there is none, write 0/)
    await expect(args.onSave).not.toHaveBeenCalled()
    await userEvent.type(screen.getByLabelText('How much is there really?'), '0')
    await screen.findByText('€80.00 is not written down')
  },
})

export const NotSaved = meta.story({
  args: { onSave: fn(() => Promise.reject(new Error('The count was not saved. Please try again.'))) },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much is there really?'), '80')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('The count was not saved. Please try again.')
  },
})

export const InLatvian = meta.story({
  globals: { ...onPhone, language: 'lv' },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Cik ir patiesībā?'), '130')
  },
})
export const InRussian = meta.story({
  globals: { ...onPhone, language: 'ru' },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Сколько там на самом деле?'), '55')
  },
})
