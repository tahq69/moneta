import { expect, fn, screen, waitFor } from 'storybook/test'

import { people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { TaxPaymentSheet } from '@/components/TaxPaymentSheet'

const meta = preview.meta({
  title: 'Blocks/TaxPaymentSheet',
  component: TaxPaymentSheet,
  parameters: { docs: { story: { inline: false, height: '760px' } } },
  args: {
    open: true,
    onClose: fn(),
    payment: { id: 1, date: '2026-05-14', who: 'Hillside Dental', description: 'Invoice 140', account: 4, amount: 240_00 },
    choice: { kind: 'health', person: 2 },
    people,
    onOpenPayment: fn(),
    onSave: fn(() => Promise.resolve()),
  },
})

type User = { click: (element: Element) => Promise<void> }

async function choose(user: User, field: string, option: string) {
  await user.click(await screen.findByLabelText(field))
  await user.click(await screen.findByRole('option', { name: option }))
  // A list that is still fading out is not ready to be checked.
  await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
}

/** Jānis paid, but it was Mia who was treated. */
export const ForSomebodyElse = meta.story({
  play: async ({ args, userEvent }) => {
    await choose(userEvent, 'Whom was it for?', 'Mia')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ kind: 'health', person: 3 }))
  },
})
export const DoesNotCount = meta.story({
  play: async ({ args, userEvent }) => {
    await choose(userEvent, 'What it counts as', 'Does not count')
    await waitFor(() => expect(screen.queryByLabelText('Whom was it for?')).not.toBeInTheDocument())
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith({ kind: 'none' }))
  },
})
/** Nobody has said yet what it is. */
export const NotKnown = meta.story({
  args: { choice: undefined },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Choose what it counts as', { selector: '[role=alert], [role=alert] *' })
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})
export const CameBack = meta.story({
  args: { payment: { id: 2, date: '2026-03-20', who: 'Hillside Dental', description: 'Invoice 122, corrected', account: 1, amount: -30_00 } },
  play: async () => {
    await screen.findByText(/^came back · /)
  },
})
export const Refused = meta.story({
  args: { onSave: fn(() => Promise.reject(new Error('Cannot reach Moneta. Start it again from the Start menu, then try again.'))) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
