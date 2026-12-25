import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import { olderPayments } from '#.storybook/fakeSeries'
import { categories, category, many, payment, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { RulePreview } from '@/components/RulePreview'
import { viewCategories } from '@/lib/categories'
import type { Match } from '@/lib/rules'
import type { Transaction } from '@/lib/transactions'

const of = (who: string, group: Match['group'], rule?: Match['rule']): Match[] =>
  transactions.filter((x) => x.who === who).map((transaction) => ({ transaction, group, rule }))

const matches: Match[] = [
  ...of('Second Page Books', 'change'),
  ...of('Bakery on the Square', 'change'),
  ...of('Garden Café', 'same'),
  ...of('Cinema Riverside', 'manual'),
  ...of('Corner Shop', 'other', { id: 1, name: 'Corner Shop → Groceries' }),
  ...of('Fuel Stop 24', 'other', { id: 2, name: 'Fuel Stop → Fuel' }),
]

const meta = preview.meta({
  title: 'Blocks/RulePreview',
  component: RulePreview,
  args: {
    preview: { checked: 46, matches },
    categories: viewCategories(categories, 'en'),
    otherOf: (x: Transaction) => (x.transfer ? 'Shared Revolut Card' : undefined),
    debtOf: (id: number) => debtViews.find((d) => d.id === id)?.name ?? '',
    extras: { except: [], manual: false, before: [] },
    onExtras: fn(),
  },
  render: function Render(args) {
    const [extras, setExtras] = useState(args.extras)
    return (
      <div className="max-w-2xl">
        <RulePreview
          {...args}
          extras={extras}
          onExtras={(next) => {
            setExtras(next)
            args.onExtras(next)
          }}
        />
      </div>
    )
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** What gets another category. A payment without its tick stays as it is. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const [first] = canvas.getAllByRole('checkbox')
    await userEvent.click(first)
    await expect(args.onExtras).toHaveBeenLastCalledWith(expect.objectContaining({ except: [matches[0].transaction.id] }))
    await canvas.findByText('1 payment stays as it is')
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** A rule about transfers: each payment says what is on its other side. */
export const Transfers = meta.story({
  args: {
    kind: 'transfer',
    preview: {
      checked: 46,
      matches: [
        { transaction: payment(4), group: 'change', side: payment(211) },
        { transaction: payment(2), group: 'change', side: 'waiting' },
        { transaction: payment(27), group: 'change', side: 'added' },
        { transaction: payment(203), group: 'manual', side: 'waiting' },
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('Other side: Jānis, 29 Nov 2026')
    await userEvent.click(canvas.getByRole('button', { name: /^Chosen by hand/ }))
    await canvas.findByText('Stays a transfer: Shared Revolut Card')
  },
})

/** A rule that finds a recurring payment: how often it seems to come. */
export const Recurring = meta.story({
  args: {
    kind: 'series',
    seriesOf: () => 'Internet',
    preview: {
      checked: 190,
      pattern: { every: 'month', next: '2026-12-24', amount: 19_99, varies: false },
      matches: [
        ...of('Quick Net', 'change'),
        ...olderPayments.filter((x) => x.who === 'Quick Net').map((transaction): Match => ({ transaction, group: 'change' })),
      ].map((match) => ({ ...match, transaction: { ...match.transaction, series: undefined } })),
    },
  },
  play: async ({ canvas }) => {
    await canvas.findByText(/Every month/)
  },
})
/** Too few of them to tell. */
export const RecurringUnsure = meta.story({
  args: { kind: 'series', seriesOf: () => 'Books', preview: { checked: 190, matches: of('Second Page Books', 'change') } },
  play: async ({ canvas }) => {
    await canvas.findByText(/^Moneta cannot tell yet how often it comes/)
  },
})

/** A rule about a debt: how much of each payment is interest, and which ones belong to no debt. */
export const Debts = meta.story({
  args: {
    kind: 'debt',
    preview: {
      checked: 46,
      matches: [
        ...of('Northern Credit', 'change').map((m) => ({ ...m, debt: m.transaction.debt })),
        ...of('Quick Loan Ltd', 'unknown'),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'No such debt 1' }))
    await canvas.findByText(/^No debt in Moneta has the contract number/)
  },
})

export const ChosenByHand = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Chosen by hand 1' }))
    await canvas.findByText('Stays in Entertainment')
    await userEvent.click(canvas.getByRole('switch', { name: 'Change these too' }))
    await canvas.findByText('Now in Entertainment')
  },
})

/** It names the rule that decides, and can go before it. */
export const AnotherRuleDecides = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Another rule decides/ }))
    await userEvent.click(canvas.getAllByRole('switch', { name: 'Put this rule first' })[0])
    await expect(args.onExtras).toHaveBeenLastCalledWith(expect.objectContaining({ before: [1] }))
  },
})
export const AnotherRuleDecidesOnPhone = meta.story({
  globals: onPhone,
  args: { preview: { checked: 46, matches: matches.filter((m) => m.group === 'other') } },
})

/** After a rule was changed. */
export const NoLongerFit = meta.story({
  args: {
    preview: {
      checked: 46,
      matches: [...of('Blue Water', 'lost'), ...of('Harbour Energy', 'same')],
    },
  },
})

/** All of them change: then there is nothing to choose between. */
export const OnlyChanges = meta.story({ args: { preview: { checked: 46, matches: of('Bakery on the Square', 'change') } } })

export const ManyPayments = meta.story({
  args: {
    preview: {
      checked: 1000,
      matches: many.map((transaction) => ({
        transaction: { ...transaction, category: category('Other') },
        group: 'change' as const,
      })),
    },
  },
})

export const NothingFits = meta.story({ args: { preview: { checked: 46, matches: [] } } })

/** A rule that only adds a tag leaves the category alone, so it does not talk about it. */
export const Tags = meta.story({
  args: {
    kind: 'tags',
    preview: { checked: 46, matches: [...of('Sunny Days Kindergarten', 'change'), ...of('Cinema Riverside', 'change'), ...of('Little Feet Shoes', 'same')] },
  },
  play: async ({ canvas }) => {
    await canvas.findByText(/Cinema Riverside/)
    await expect(canvas.queryByText(/Now in/)).not.toBeInTheDocument()
  },
})
