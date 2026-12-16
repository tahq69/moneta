import { expect, fn, screen, waitFor } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import { payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { DebtPaymentSheet } from '@/components/DebtPaymentSheet'

const of = (who: string) => transactions.find((x) => x.who === who)!
const fresh = (who: string) => ({ ...of(who), debt: undefined, by: undefined })

const meta = preview.meta({
  title: 'Blocks/DebtPaymentSheet',
  component: DebtPaymentSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    transaction: fresh('Harbour Leasing'),
    account: 'Jānis SEB Checking',
    debts: debtViews,
    onOpenDebts: fn(),
    onSave: fn(() => Promise.resolve()),
  },
})

/** The contract number stands in the payment, so the debt is chosen, and the interest is worked out from its rate. */
export const FoundByItsNumber = meta.story({
  play: async ({ args, userEvent }) => {
    await expect(await screen.findByLabelText('Debt')).toHaveTextContent('Car leasing')
    await expect(screen.getByRole('radio', { name: /^Both together/ })).toBeChecked()
    await screen.findByText(/^The debt gets €\d+\.\d\d smaller\.$/)
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ id: 1, interest: 30_25 }))
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** Nothing in the payment says which one it is. */
export const ChooseTheDebt = meta.story({
  args: { transaction: payment(2) },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Choose which debt it pays back.')
    await userEvent.click(screen.getByLabelText('Debt'))
    await userEvent.click(await screen.findByRole('option', { name: 'Washing machine' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ id: 4, interest: 0 }))
  },
})

/** Some banks take the interest as a payment of its own. */
export const OnlyInterest = meta.story({
  args: { transaction: fresh('Northern Credit') },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('radio', { name: /^Only interest/ }))
    await screen.findByText('The debt does not get smaller.')
  },
})

/** There cannot be more interest than was paid. */
export const TooMuchInterest = meta.story({
  play: async ({ args, userEvent }) => {
    const field = await screen.findByLabelText('Interest in it')
    await userEvent.clear(field)
    await userEvent.type(field, '500')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await screen.findByText('Write an amount from 0 to €212.00.')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

/** It pays a debt already, and another one can be chosen. */
export const Change = meta.story({ args: { transaction: of('Harbour Bank') } })

export const NoDebtsYet = meta.story({
  args: { debts: [] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Open debts' }))
    await expect(args.onOpenDebts).toHaveBeenCalledOnce()
  },
})

export const NotSaved = meta.story({
  args: { onSave: () => Promise.reject(new Error('The payment was not saved. Please try again.')) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The payment was not saved. Please try again.')
  },
})
