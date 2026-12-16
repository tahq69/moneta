import { expect, screen, waitFor, within } from 'storybook/test'

import { endlessDebts } from '#.storybook/fakeDebts'
import { transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Debt',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/debts/1' },
})

const onPhone = { viewport: { value: 'phone' } }

/** What is left, when it ends, and what was paid. The dashed line is the schedule of the lender. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Car leasing' })
    await canvas.findByText(/late, it was due 15 Aug 2026/)
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** An extra payment, and no schedule. */
export const CreditCard = meta.story({
  args: { path: '/debts/3' },
  play: async ({ canvas }) => {
    await canvas.findByText(/extra payment/)
  },
})

/** What the lender wants. What is paid is folded away. */
export const Schedule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Schedule' }))
    await canvas.findByText('Comes next')
    await userEvent.click(canvas.getByRole('button', { name: 'Show 7 paid ones' }))
    await canvas.findByText('Paid late: 29 Aug 2026')
  },
})
export const ScheduleOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Schedule' }))
    await canvas.findByText('Comes next')
  },
})

/** A line can be changed, added and deleted. */
export const ChangeTheSchedule = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Schedule' }))
    await userEvent.click(await canvas.findByRole('button', { name: /^15 Dec 2026/ }))
    const sheet = within(await screen.findByRole('dialog'))
    await userEvent.type(sheet.getByLabelText('Fee'), '2,50')
    await userEvent.click(sheet.getByRole('button', { name: 'Save' }))
    await canvas.findByText(/€2\.50 fee/)
    await userEvent.click(await canvas.findByRole('button', { name: /^15 Dec 2026/ }))
    await userEvent.click(within(await screen.findByRole('dialog')).getByRole('button', { name: 'Delete' }))
    await screen.findByText('The payment is deleted.')
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^15 Dec 2026/ })).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: /^15 Dec 2026/ })
  },
})

export const NoSchedule = meta.story({
  args: { path: '/debts/2' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Schedule' }))
    await canvas.findByText('No schedule yet')
  },
})

/** How payments find the debt by themselves. */
export const Rules = meta.story({
  args: { path: '/debts/2' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Rules' }))
    await canvas.findByRole('button', { name: /Debt by its contract number, interest/ })
  },
})

export const NoRules = meta.story({
  args: { path: '/debts/4' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Rules' }))
    await canvas.findByText(/^No rule finds the payments of this debt yet/)
    await userEvent.click(canvas.getByRole('button', { name: 'Make a rule' }))
    await canvas.findByText('New rule')
  },
})

/** A payment was due and did not come. */
export const MissingPayment = meta.story({
  args: { transactions: transactions.filter((x) => !(x.debt?.id === 1 && x.date.startsWith('2026-11'))) },
  play: async ({ canvas, userEvent }) => {
    await canvas.findByText('The payment of 15 Nov 2026 is not here yet')
    await userEvent.click(canvas.getByRole('button', { name: 'Schedule' }))
    await canvas.findByText('The payment is not here')
  },
})

/** It leaves the plan, and can come back. */
export const PayOff = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change the debt' }))
    await userEvent.click(await screen.findByRole('button', { name: 'It is paid off' }))
    await screen.findByText('“Car leasing” is paid off. Well done!')
    await canvas.findByText('You paid back all €14,500.00.')
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByText('Still to pay back')
  },
})
export const PaidOff = meta.story({ args: { path: '/debts/5' } })

/** Its payments stay. */
export const DeleteAndUndo = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change the debt' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await screen.findByText('“Car leasing” is deleted.')
    await canvas.findByText('Your debts')
    await expect(canvas.queryByRole('button', { name: /^Car leasing/ })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await canvas.findByRole('button', { name: /^Car leasing/ })
  },
})

export const NeverEnds = meta.story({ args: { debts: endlessDebts, transactions: [] } })
export const Loading = meta.story({ args: { loading: true } })

export const Failed = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByRole('heading', { name: 'Car leasing' })
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The debt was not changed. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Change the debt' }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('The debt was not changed. Please try again.')
  },
})
