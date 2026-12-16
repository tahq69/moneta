import { expect, fn, screen, waitFor } from 'storybook/test'

import { openMenu } from '#.storybook/a11y'
import { payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionMenu } from '@/components/TransactionMenu'

const of = (who: string) => ({ transaction: transactions.find((x) => x.who === who)!, name: who })

const meta = preview.meta({
  title: 'Components/TransactionMenu',
  component: TransactionMenu,
  parameters: { a11y: openMenu, docs: { story: { inline: false, height: '260px' } } },
  args: { ...of('Cinema Riverside'), onOpen: fn(), onMakeRule: fn(), onOpenRule: fn(), onRelease: fn(), onTransfer: fn(), onNotTransfer: fn(), onDebt: fn(), onNotDebt: fn() },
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
    await expect(await screen.findAllByRole('menuitem')).toHaveLength(4)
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
