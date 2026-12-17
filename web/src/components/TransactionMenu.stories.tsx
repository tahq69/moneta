import { expect, fn, screen, waitFor } from 'storybook/test'

import { openMenu } from '#.storybook/a11y'
import { cashPayments } from '#.storybook/fakeCash'
import { payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionMenu } from '@/components/TransactionMenu'

const of = (who: string) => ({ transaction: transactions.find((x) => x.who === who)!, name: who })

const meta = preview.meta({
  title: 'Components/TransactionMenu',
  component: TransactionMenu,
  parameters: { a11y: openMenu, docs: { story: { inline: false, height: '260px' } } },
  args: { ...of('Cinema Riverside'), onOpen: fn(), onMakeRule: fn(), onOpenRule: fn(), onRelease: fn(), onTransfer: fn(), onNotTransfer: fn(), onDebt: fn(), onNotDebt: fn(), onSeries: fn(), onNotSeries: fn() },
})

export const ChosenByHand = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Cinema Riverside”' }))
    await screen.findByRole('menuitem', { name: 'Let the rules decide' })
  },
})

export const ChosenByRule = meta.story({
  args: of('Corner Shop'),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Corner Shop”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Open the rule' }))
    await waitFor(() => expect(args.onOpenRule).toHaveBeenCalledWith(1))
  },
})

export const WithoutCategory = meta.story({
  args: of('Old Town Bistro'),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Old Town Bistro”' }))
    await expect(await screen.findAllByRole('menuitem')).toHaveLength(5)
  },
})

export const Debt = meta.story({
  args: of('Harbour Leasing'),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Harbour Leasing”' }))
    await screen.findByRole('menuitem', { name: 'Change the debt' })
    await userEvent.click(screen.getByRole('menuitem', { name: 'It does not pay a debt' }))
    await waitFor(() => expect(args.onNotDebt).toHaveBeenCalledOnce())
  },
})

/** One of a recurring payment. */
export const Recurring = meta.story({
  args: of('Quick Net'),
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Quick Net”' }))
    await screen.findByRole('menuitem', { name: 'Change which one it is' })
    await userEvent.click(screen.getByRole('menuitem', { name: 'It is not recurring' }))
    await waitFor(() => expect(args.onNotSeries).toHaveBeenCalledOnce())
  },
})

/** Money between own accounts has no category for a rule to decide. */
export const Transfer = meta.story({
  args: { transaction: payment(203), name: 'Revolut' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Revolut”' }))
    await screen.findByRole('menuitem', { name: 'Change the other account' })
    await userEvent.click(screen.getByRole('menuitem', { name: 'It is not a transfer' }))
    await waitFor(() => expect(args.onNotTransfer).toHaveBeenCalledWith(payment(203)))
  },
})

/** Opens the list of tags, at the same button. */
export const WithTags = meta.story({
  args: { onTags: fn() },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: 'More for “Cinema Riverside”' })
    await userEvent.click(button)
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Choose tags' }))
    await waitFor(() => expect(args.onTags).toHaveBeenCalledWith(button))
  },
})

/** A single payment can be a part of the tax refund, whatever its category says. */
export const ForTheTaxRefund = meta.story({
  args: { onTax: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Cinema Riverside”' }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Tax refund' }))
    await waitFor(() => expect(args.onTax).toHaveBeenCalledWith(args.transaction))
  },
})

/** What people wrote down themselves can be changed and deleted. */
export const PaidInCash = meta.story({
  args: { transaction: cashPayments[1], name: 'Market', onEdit: fn(), onDelete: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'More for “Market”' }))
    await screen.findByRole('menuitem', { name: 'Delete the payment' })
    await userEvent.click(screen.getByRole('menuitem', { name: 'Change the payment' }))
    await waitFor(() => expect(args.onEdit).toHaveBeenCalledWith(cashPayments[1]))
  },
})
