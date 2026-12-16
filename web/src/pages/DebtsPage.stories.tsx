import { expect, screen, waitFor, within } from 'storybook/test'

import { debts, endlessDebts, mortgageDebts } from '#.storybook/fakeDebts'
import { transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Debts',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/debts' },
})

const onPhone = { viewport: { value: 'phone' } }
const closed = debts.filter((d) => d.closed)

/** What is owed, until when, and what the plan is worth. The payments of a loan that Moneta does not know are offered. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByText('€10,572.08')
    await canvas.findByText('You owe €248.02 less than planned')
    await canvas.findByRole('button', { name: /^Contract QL-9032: is it a debt\?/ })
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** Another plan is shown at once: the date, the chart and the list. It is saved only with the button. */
export const ChangeThePlan = meta.story({
  play: async ({ canvas, userEvent }) => {
    const extra = await canvas.findByLabelText('On top each month')
    await userEvent.clear(extra)
    await userEvent.type(extra, '400')
    await canvas.findByText('Free of debts with this plan')
    await userEvent.click(canvas.getByRole('radio', { name: /^The smallest first/ }))
    await userEvent.click(canvas.getByRole('button', { name: 'Save the plan' }))
    await screen.findByText(/^Your plan is saved/)
    // Nothing to compare with yet.
    await waitFor(() => expect(canvas.queryByText(/less than planned$/)).not.toBeInTheDocument())
  },
})

/** Not saved yet. */
export const AnotherPlan = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: /^One that you choose/ }))
    await expect(canvas.getByLabelText('Debt')).toHaveTextContent('Credit card')
    await canvas.findByText('Free of debts with this plan')
    await expect((await canvas.findAllByText('October 2028'))[0]).toBeVisible()
  },
})

export const BackToTheSavedPlan = meta.story({
  play: async ({ canvas, userEvent }) => {
    const extra = await canvas.findByLabelText('On top each month')
    await userEvent.type(extra, '9')
    await userEvent.click(await canvas.findByRole('button', { name: 'Back to your plan' }))
    await expect(canvas.getByLabelText('On top each month')).toHaveValue('150.00')
    await expect(canvas.queryByRole('button', { name: 'Save the plan' })).not.toBeInTheDocument()
  },
})

/** One more payment from a bonus. Nothing is saved. */
export const WhatIf = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(await canvas.findByLabelText('Pay once'), '1000')
    await canvas.findByText(/^Free of debts: \w+ 2028\. \d months? sooner\. €\d+\.\d\d less interest\.$/)
  },
})

/** What the plan wanted and what was, month by month. */
export const MonthByMonth = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Month by month' }))
    const sheet = within(await screen.findByRole('dialog'))
    await expect(sheet.getAllByRole('row')).toHaveLength(8)
    await sheet.findByText('€248.02 less')
  },
})

/** The lender and the number are filled in already. The rule that goes by the number then finds the payments. */
export const AddTheUnknownLoan = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Contract QL-9032/ }))
    const sheet = within(await screen.findByRole('dialog'))
    await expect(sheet.getByLabelText(/^Contract number/)).toHaveValue('QL-9032')
    await userEvent.type(sheet.getByLabelText('Name'), 'Quick loan')
    await userEvent.type(sheet.getByLabelText('Left to pay'), '600')
    await userEvent.type(sheet.getByLabelText('Payment each month'), '58')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await screen.findByText('“Quick loan” is saved.')
    await canvas.findByRole('button', { name: /^Quick loan/ })
    await expect(canvas.queryByRole('button', { name: /^Contract QL-9032/ })).not.toBeInTheDocument()
  },
})

/** Those that are paid off are folded away. */
export const PaidOff = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: '1 paid off' }))
    await canvas.findByText('Paid off 12 Mar 2026')
  },
})

/** A payment was due and did not come. */
export const MissingPayment = meta.story({
  args: { transactions: transactions.filter((x) => !(x.debt?.id === 1 && x.date.startsWith('2026-11'))) },
  play: async ({ canvas }) => {
    await canvas.findByText('The payment of 15 Nov 2026 is not here yet')
    await canvas.findByText(/more than planned$|less than planned$|^Everything goes as planned$/)
  },
})

/** Nothing is paid on top: the plan is worth nothing yet. */
export const OnlyTheUsualPayments = meta.story({ args: { plan: { strategy: 'one', extra: 0 } } })

/** The payment does not even cover the interest. */
export const NeverEnds = meta.story({
  args: { debts: endlessDebts, plan: { strategy: 'rate', extra: 0 } },
  play: async ({ canvas }) => {
    await canvas.findByText('“Credit card” never ends like this')
    await expect(canvas.getAllByText('Never')[0]).toBeVisible()
  },
})

/** Many years, and one debt much larger than the others. */
export const WithMortgage = meta.story({ args: { debts: mortgageDebts } })
export const WithMortgageOnPhone = meta.story({ args: { debts: mortgageDebts }, globals: onPhone })

/** A loan in the payments is the best way to begin. */
export const NoDebts = meta.story({
  args: { debts: [] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Contract QL-9032: is it a debt?' }))
    await expect(await screen.findByLabelText(/^Who lent it/)).toHaveValue('Quick Loan Ltd')
  },
})
export const NoDebtsOnPhone = meta.story({ args: { debts: [], transactions: [] }, globals: onPhone })

export const AllPaid = meta.story({ args: { debts: closed, transactions: [] } })
export const AllPaidOnPhone = meta.story({ args: { debts: closed, transactions: [] }, globals: onPhone })

export const Loading = meta.story({ args: { loading: true } })

export const Failed = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByText('Still to pay back')
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The plan was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('radio', { name: /^The smallest first/ }))
    await userEvent.click(await canvas.findByRole('button', { name: 'Save the plan' }))
    await canvas.findByText('The plan was not saved. Please try again.')
  },
})
