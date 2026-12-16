import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import { series } from '#.storybook/fakeSeries'
import preview from '#.storybook/preview'
import { SeriesSheet } from '@/components/SeriesSheet'

const meta = preview.meta({
  title: 'Blocks/SeriesSheet',
  component: SeriesSheet,
  parameters: { docs: { story: { inline: false, height: '900px' } } },
  args: {
    open: true,
    onClose: fn(),
    accounts,
    people,
    today: '2026-11-18',
    onSave: fn(() => Promise.resolve()),
    onEnded: fn(),
    onDelete: fn(),
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** By hand, before its first payment is here. */
export const NewOne = meta.story({
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByLabelText('Name'), 'Magazine')
    await userEvent.type(screen.getByLabelText('Amount'), '6,50')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() =>
      expect(args.onSave).toHaveBeenCalledWith(
        expect.objectContaining({ name: 'Magazine', kind: 'out', every: 'month', next: '2026-12-18', amount: 6_50 }),
      ),
    )
  },
})
export const NewOneOnPhone = meta.story({ globals: onPhone })

/** Money that comes in can be the payday. */
export const Income = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Money in' }))
    await screen.findByRole('switch', { name: 'Payday' })
  },
})

/** The amount is not asked for twice: it is about the usual one. */
export const Change = meta.story({
  args: { series: series[1] },
  play: async ({ args, userEvent }) => {
    const amount = await screen.findByLabelText('About how much')
    await userEvent.clear(amount)
    await userEvent.type(amount, '61')
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onSave).toHaveBeenCalledWith(expect.objectContaining({ name: 'Electricity', amount: 61_00 })))
  },
})
export const ChangeOnPhone = meta.story({ args: { series: series[1] }, globals: onPhone })

export const End = meta.story({
  args: { series: series[9] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'It has ended' }))
    await expect(args.onEnded).toHaveBeenCalledWith(true)
  },
})
export const Ended = meta.story({
  args: { series: series[16] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'It goes on' }))
    await expect(args.onEnded).toHaveBeenCalledWith(false)
  },
})

export const Delete = meta.story({
  args: { series: series[16] },
  play: async ({ args, userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Delete' }))
    const dialog = within(await screen.findByRole('alertdialog'))
    await userEvent.click(dialog.getByRole('button', { name: 'Delete' }))
    await waitFor(() => expect(args.onDelete).toHaveBeenCalledOnce())
  },
})

/** The server says no, and what was typed stays. */
export const Refused = meta.story({
  args: { series: series[3], onSave: fn(() => Promise.reject(new Error('Moneta could not save. Try again.'))) },
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByText('Moneta could not save. Try again.')
  },
})
