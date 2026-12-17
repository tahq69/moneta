import { expect, fn, screen, waitFor } from 'storybook/test'

import { cashPayments } from '#.storybook/fakeCash'
import { debtViews } from '#.storybook/fakeDebts'
import { series } from '#.storybook/fakeSeries'
import { tags } from '#.storybook/fakeTags'
import { categories, category, payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionSheet } from '@/components/TransactionSheet'

const of = (who: string) => transactions.find((x) => x.who === who)!

const meta = preview.meta({
  title: 'Blocks/TransactionSheet',
  component: TransactionSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    transaction: of('Cinema Riverside'),
    account: 'Anna Swedbank Checking',
    categories,
    recent: [category('Groceries')],
    onMakeRule: fn(),
    onOpenRule: fn(),
    onRelease: fn(),
    onTransfer: fn(),
    onNotTransfer: fn(),
    onDebt: fn(),
    onNotDebt: fn(),
    onSeries: fn(),
    onNotSeries: fn(),
    onOpenSeries: fn(),
    onOpenDebt: fn(),
    onSave: fn(() => Promise.resolve()),
  },
})

const onPhone = { viewport: { value: 'phone' } }

export const ChosenByHand = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** It says which rule chose the category. */
export const ChosenByRule = meta.story({
  args: { transaction: of('Corner Shop') },
  play: async ({ args, userEvent }) => {
    await screen.findByText(/Corner Shop → Groceries/)
    await userEvent.click(screen.getByRole('button', { name: 'Open the rule' }))
    await expect(args.onOpenRule).toHaveBeenCalledWith(1)
  },
})

/** It is one of a recurring payment, and has its own category as well. */
export const Recurring = meta.story({
  args: { transaction: of('Quick Net'), series: series[3] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Open the recurring payment' }))
    await expect(args.onOpenSeries).toHaveBeenCalledWith(4)
  },
})
export const RecurringOnPhone = meta.story({ args: { transaction: of('Quick Net'), series: series[3] }, globals: onPhone })

export const ChooseCategory = meta.story({
  args: { transaction: of('Old Town Bistro') },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByLabelText(/^Category/))
    await userEvent.click(await screen.findByRole('option', { name: 'Cafes and restaurants' }))
    await userEvent.type(screen.getByLabelText(/^Note/), 'Lunch with Laura')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith({
        category: category('Cafes and restaurants'),
        note: 'Lunch with Laura',
      }),
    )
  },
})

/** On phones the list of categories is a sheet over this one. */
export const ChooseCategoryOnPhone = meta.story({
  args: { transaction: of('Old Town Bistro') },
  globals: onPhone,
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByLabelText(/^Category/))
    await screen.findByRole('dialog', { name: 'Choose a category' })
  },
})

/** Money between own accounts: where it went stands in the place of the category. */
export const Transfer = meta.story({
  args: { transaction: payment(203), other: { name: 'Shared Revolut Card', side: 'joined' } },
  play: async ({ args, userEvent }) => {
    await screen.findByText(/^The payment on the other side is here too\. Moneta saw the same amount/)
    await userEvent.click(screen.getByRole('button', { name: 'It is not a transfer' }))
    await expect(args.onNotTransfer).toHaveBeenCalledOnce()
  },
})
export const TransferOnPhone = meta.story({
  args: { transaction: payment(205), other: { name: 'Mia Swedbank Life Investment', side: 'added' } },
  globals: onPhone,
})

/** The line in an account without statements: nothing to change here. */
export const AddedByMoneta = meta.story({
  args: {
    transaction: payment(206),
    account: 'Mia Swedbank Life Investment',
    other: { name: 'Anna Swedbank Checking', side: 'joined' },
  },
  play: async () => {
    await screen.findByText(/^Moneta added this line itself/)
    await expect(screen.queryByRole('button', { name: 'It is not a transfer' })).not.toBeInTheDocument()
  },
})

/** What of it made the debt smaller, and what was only interest. */
export const Debt = meta.story({
  args: { transaction: of('Harbour Leasing'), debt: debtViews[0] },
  play: async ({ args, userEvent }) => {
    await screen.findByText(/Harbour Leasing → Car leasing/)
    await userEvent.click(screen.getByRole('button', { name: 'Open the debt' }))
    await expect(args.onOpenDebt).toHaveBeenCalledWith(1)
  },
})
export const DebtOnPhone = meta.story({ args: { transaction: of('Harbour Bank'), debt: debtViews[2] }, globals: onPhone })

export const MoneyIn = meta.story({ args: { transaction: of('Laura') } })

/** For when something looks wrong. */
export const AsTheBankWroteIt = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'As the bank wrote it' }))
    await waitFor(() => expect(screen.getByText('Beneficiary')).toBeVisible())
  },
})

export const EveryDetail = meta.story({
  args: {
    transaction: {
      ...of('Mountain Outdoor International Equipment Store'),
      reference: 'RF18 5390 0754 7034',
      fee: 1_20,
    },
  },
})

export const NotSaved = meta.story({
  args: { onSave: fn(() => Promise.reject(new Error('The payment was not saved. Please try again.'))) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The payment was not saved. Please try again.')
  },
})

const withTags = { tags, onNewTag: fn(() => Promise.resolve({ ...tags[0], id: 99, name: 'Trip to Tallinn' })) }

export const WithTags = meta.story({ args: withTags })
export const WithTagsOnPhone = meta.story({ args: withTags, globals: onPhone })

/** It says which rule added a tag, and that a removed one does not come back. */
export const TagOfARule = meta.story({
  args: { ...withTags, transaction: of('Fuel Stop 24') },
  play: async ({ args, userEvent }) => {
    await screen.findByText('Added by the rule “Fuel Stop → Fuel”.')
    await userEvent.click(screen.getByRole('button', { name: 'Remove “Car”' }))
    await screen.findByText('No rule will add it to this payment again.')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ tags: [] })))
  },
})

/** The state gives tax back for some payments, whatever their category. */
export const ForTheTaxRefund = meta.story({
  args: { onTax: fn() },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Tax refund' }))
    await waitFor(() => expect(args.onTax).toHaveBeenCalledWith(args.transaction))
  },
})

/** People wrote it down, so all of it can be changed. */
export const PaidInCash = meta.story({
  args: { transaction: cashPayments[1], account: 'Jānis Cash', onEdit: fn(), onDelete: fn() },
  play: async ({ args, userEvent }) => {
    await screen.findByText('Written down by hand')
    await userEvent.click(screen.getByRole('button', { name: 'Change the payment' }))
    await expect(args.onEdit).toHaveBeenCalledOnce()
  },
})

/** What nobody had written down when the cash was counted. Only its category and the count itself can be changed. */
export const CashCount = meta.story({
  args: {
    transaction: { id: 9101, account: 5, date: '2026-11-30', amount: -25_00, counted: 55_00, category: category('Cash, not recorded'), by: { source: 'manual' } },
    account: 'Jānis Cash',
    onEdit: fn(),
    onDelete: fn(),
  },
  play: async ({ args, userEvent }) => {
    await screen.findByText(/^You counted €55\.00 on 30 Nov/)
    await expect(screen.queryByRole('button', { name: 'Make a rule from it' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Remove the count' }))
    await expect(args.onDelete).toHaveBeenCalledOnce()
  },
})
/** More than Moneta knew of: the statement with the withdrawal comes later. */
export const CashCountWithMore = meta.story({
  args: {
    transaction: { id: 9102, account: 5, date: '2026-11-30', amount: 50_00, counted: 130_00, transfer: { with: 'outside' }, by: { source: 'manual' } },
    account: 'Jānis Cash',
    other: { name: 'An account whose statement is not here yet', side: 'waiting' },
    onDelete: fn(),
  },
})
