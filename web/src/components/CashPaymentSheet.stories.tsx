import { expect, fn, screen, waitFor } from 'storybook/test'

import { cashPayments } from '#.storybook/fakeCash'
import { accounts as family, people } from '#.storybook/fakeHousehold'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { CashPaymentSheet } from '@/components/CashPaymentSheet'
import type { Account } from '@/lib/accounts'

const JANIS = 5
const wallet = family.find((a) => a.id === JANIS)!
const own: Account = { ...wallet, id: 20, owner: 1, balance: 42_00 }
/** 15 euros were there, and 25 nobody had written down. */
const counted: Account = { ...wallet, balance: 15_00, counted: { date: '2026-11-28', difference: -25_00 } }

const meta = preview.meta({
  title: 'Blocks/CashPaymentSheet',
  component: CashPaymentSheet,
  parameters: { docs: { story: { inline: false, height: '800px' } } },
  args: {
    open: true,
    onClose: fn(),
    accounts: family,
    people,
    categories,
    recent: [category('Groceries'), category('Cafes and restaurants')],
    today: '2026-11-30',
    onSave: fn(() => Promise.resolve()),
    onCount: fn(),
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** The amount is enough. Everything else can wait, or is there already. */
export const New = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '8,50')
    await screen.findByText('Then there is €71.50 left.')
    await userEvent.click(screen.getByLabelText(/^Category/))
    await userEvent.click((await screen.findAllByRole('option', { name: 'Groceries' }))[0])
    await userEvent.type(screen.getByLabelText('Where (optional)'), 'Market')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith(
        { account: JANIS, date: '2026-11-30', amount: -8_50, category: category('Groceries'), who: 'Market' },
        false,
      ),
    )
  },
})
export const NewOnPhone = meta.story({ globals: onPhone })

/** In the evening, one after the other: the form is empty again and the cursor is back at the amount. */
export const SeveralInARow = meta.story({
  globals: onPhone,
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '3')
    await userEvent.click(screen.getByRole('button', { name: 'Save and add another' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ amount: -3_00 }), true))
    await waitFor(() => expect(screen.getByLabelText('How much?')).toHaveValue(''))
    await expect(screen.getByLabelText('How much?')).toHaveFocus()
    await screen.findByText('Paid in cash: €3.00 saved.')
    await expect(args.onClose).not.toHaveBeenCalled()
  },
})

export const Received = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Received' }))
    await userEvent.type(screen.getByLabelText('How much?'), '20')
    await userEvent.type(screen.getByLabelText('From whom (optional)'), 'Grandmother')
    await screen.findByText('Then there is €100.00 left.')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ amount: 20_00, who: 'Grandmother' }), false))
  },
})

export const AmountMissing = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Write how much it was.')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

/** A withdrawal may be missing, so it can be saved anyway. */
export const MoreThanThereIs = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '92')
    await screen.findByText(/^That is €12\.00 more than Moneta thinks there is/)
  },
})

/** The own wallet comes first; people choose another one. */
export const TwoWallets = meta.story({
  args: { accounts: [...family, own] },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '2')
    await screen.findByText('Then there is €40.00 left.')
    await userEvent.click(screen.getByLabelText('Whose cash?'))
    await userEvent.click(await screen.findByRole('option', { name: 'Jānis Cash' }))
    await screen.findByText('Then there is €78.00 left.')
  },
})

/** A forgotten payment, remembered after the cash was counted: it was a part of what was missing. */
export const FromBeforeTheCount = meta.story({
  args: { accounts: family.map((a) => (a.id === JANIS ? counted : a)), today: '2026-11-28' },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '12')
    await screen.findByText(/€25\.00 was not written down\. This payment is a part of that/)
  },
})

/** What was written down can be changed, all of it. */
export const Change = meta.story({
  args: { payment: cashPayments[1] },
  play: async ({ args, userEvent }) => {
    const amount = await screen.findByLabelText('How much?')
    await expect(amount).toHaveValue('18.50')
    await expect(screen.queryByRole('button', { name: 'Save and add another' })).not.toBeInTheDocument()
    await userEvent.clear(amount)
    await userEvent.type(amount, '19')
    await screen.findByText('Then there is €79.50 left.')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ amount: -19_00, who: 'Market' }), false))
  },
})

export const NotSaved = meta.story({
  args: { onSave: fn(() => Promise.reject(new Error('The payment was not saved. Please try again.'))) },
  play: async ({ userEvent }) => {
    await userEvent.type(await screen.findByLabelText('How much?'), '5')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('The payment was not saved. Please try again.')
  },
})

export const InLatvian = meta.story({ globals: { ...onPhone, language: 'lv' } })
export const InRussian = meta.story({ globals: { ...onPhone, language: 'ru' } })
