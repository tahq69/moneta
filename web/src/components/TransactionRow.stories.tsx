import { expect, fn } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import { tags } from '#.storybook/fakeTags'
import { categories, payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionMenu } from '@/components/TransactionMenu'
import { TransactionRow } from '@/components/TransactionRow'
import { viewCategories } from '@/lib/categories'

const views = viewCategories(categories, 'en')
const of = (who: string) => {
  const transaction = transactions.find((x) => x.who === who)!
  return { transaction, category: transaction.category === undefined ? undefined : views.get(transaction.category) }
}

const meta = preview.meta({
  title: 'Components/TransactionRow',
  component: TransactionRow,
  args: { ...of('Corner Shop'), account: 'Anna Swedbank Checking', onOpen: fn(), onChooseCategory: fn() },
  render: (args) => (
    <ul className="max-w-2xl">
      <TransactionRow {...args} />
    </ul>
  ),
})

const onPhone = { viewport: { value: 'phone' } }

/** The row opens the payment; the category inside it changes only the category. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /category of “Corner Shop”/ }))
    await expect(args.onChooseCategory).toHaveBeenCalledOnce()
    await expect(args.onOpen).not.toHaveBeenCalled()
    await userEvent.click(canvas.getByRole('button', { name: 'Corner Shop' }))
    await expect(args.onOpen).toHaveBeenCalledOnce()
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** What still needs a choice looks like a button. */
export const WithoutCategory = meta.story({ args: of('Old Town Bistro') })
export const WithoutCategoryOnPhone = meta.story({ args: of('Old Town Bistro'), globals: onPhone })

/** Where there is room, the row has a menu too. */
export const WithMenu = meta.story({
  args: {
    menu: (
      <TransactionMenu
        transaction={of('Corner Shop').transaction}
        name="Corner Shop"
        onOpen={fn()}
        onMakeRule={fn()}
        onOpenRule={fn()}
        onRelease={fn()}
        onTransfer={fn()}
        onNotTransfer={fn()}
        onDebt={fn()}
        onNotDebt={fn()}
        onSeries={fn()}
        onNotSeries={fn()}
      />
    ),
  },
})

/** Money between own accounts: both sides are one line, neither in nor out. */
export const Transfer = meta.story({ args: { transaction: payment(203), other: 'Shared Revolut Card', whole: true } })
export const TransferOnPhone = meta.story({
  args: { transaction: payment(203), other: 'Shared Revolut Card', whole: true },
  globals: onPhone,
})

/** The debt stands in the place of the category. */
export const Debt = meta.story({ args: { ...of('Harbour Leasing'), debt: debtViews[0] } })
export const DebtOnPhone = meta.story({ args: { ...of('Harbour Leasing'), debt: debtViews[0] }, globals: onPhone })

/** It comes again and again: a small sign beside what it was for. */
export const Recurring = meta.story({ args: of('Quick Net') })
export const RecurringOnPhone = meta.story({ args: of('Quick Net'), globals: onPhone })

/** In a list of one account it is what came there, or what left. */
export const TransferOfOneAccount = meta.story({
  args: { transaction: payment(204), other: 'Anna Swedbank Checking', account: undefined },
})

export const MoneyIn = meta.story({ args: of('Northwind Ltd') })
export const WithNote = meta.story({ args: of('Cinema Riverside') })

/** Cash withdrawals have no one to name, and may cost a fee. */
export const WithFee = meta.story({
  args: {
    transaction: transactions.find((x) => x.fee)!,
    category: views.get(transactions.find((x) => x.fee)!.category!),
  },
})

export const LongNames = meta.story({ args: of('Mountain Outdoor International Equipment Store') })
export const LongNamesOnPhone = meta.story({
  args: of('Mountain Outdoor International Equipment Store'),
  globals: onPhone,
})

const car = tags.filter((tag) => tag.id === 2)
const many = tags.filter((tag) => !tag.archived)

/** Its tags, under the details. More than two are a number. */
export const WithTags = meta.story({ args: { ...of('Fuel Stop 24'), tags: car } })
export const WithTagsOnPhone = meta.story({ args: { ...of('Fuel Stop 24'), tags: car }, globals: onPhone })
export const WithManyTags = meta.story({ args: { ...of('Cinema Riverside'), tags: many } })
export const WithManyTagsOnPhone = meta.story({ args: { ...of('Cinema Riverside'), tags: many }, globals: onPhone })

/** While people choose several, pressing the row does only that. */
export const ToChoose = meta.story({
  args: { tick: { on: false, onTick: fn() }, menu: null },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('checkbox', { name: 'Corner Shop' }))
    await expect(args.tick!.onTick).toHaveBeenCalledOnce()
    await expect(args.onOpen).not.toHaveBeenCalled()
  },
})
export const Chosen = meta.story({ args: { tick: { on: true, onTick: fn() }, menu: null, tags: car } })
export const ChosenOnPhone = meta.story({ args: { tick: { on: true, onTick: fn() }, tags: car }, globals: onPhone })

/** The other side of a transfer that Moneta added itself: it is not a payment of its own. */
export const CannotBeChosen = meta.story({
  args: { transaction: payment(203), other: 'Shared Revolut Card', tick: { on: false }, menu: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('checkbox')).toBeDisabled()
  },
})
