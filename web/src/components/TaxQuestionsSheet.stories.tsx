import { expect, fn, screen, waitFor, within } from 'storybook/test'

import { people } from '#.storybook/fakeHousehold'
import preview from '#.storybook/preview'
import { TaxQuestionsSheet } from '@/components/TaxQuestionsSheet'
import type { TaxQuestion } from '@/lib/tax'

const questions: TaxQuestion[] = [
  {
    id: 'clinic',
    who: 'Little Oak Clinic',
    kind: 'health',
    payments: [
      { id: 2, date: '2026-09-28', who: 'Little Oak Clinic', description: 'Check-up', account: 7, amount: 45_00 },
      { id: 1, date: '2026-08-12', who: 'Little Oak Clinic', description: 'Vaccination', account: 7, amount: 60_00 },
    ],
  },
  { id: 'books', who: 'Second Page Books', payments: [{ id: 3, date: '2026-10-03', who: 'Second Page Books', account: 1, amount: 18_40 }] },
]

const meta = preview.meta({
  title: 'Blocks/TaxQuestionsSheet',
  component: TaxQuestionsSheet,
  parameters: { docs: { story: { inline: false, height: '900px' } } },
  args: { open: true, onClose: fn(), questions, people, onAnswer: fn(() => Promise.resolve()) },
})

const ask = async (name: RegExp) => within(await screen.findByRole('region', { name }))

/** A doctor counts; only the person is missing. One answer is for all payments to the same payee. */
export const ForWhom = meta.story({
  play: async ({ args, userEvent }) => {
    const clinic = await ask(/^Little Oak Clinic/)
    await expect(clinic.getByRole('button', { name: 'Save' })).toBeDisabled()
    await userEvent.click(clinic.getByRole('button', { name: 'Mia' }))
    await userEvent.click(clinic.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onAnswer).toHaveBeenCalledWith([2, 1], { kind: 'health', person: 3 }))
  },
})
/** Of what children cost only some counts, so Moneta asks that first. */
export const DoesItCount = meta.story({
  play: async ({ args, userEvent }) => {
    const books = await ask(/^Second Page Books/)
    await userEvent.click(books.getByRole('button', { name: 'Does not count' }))
    await userEvent.click(books.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(args.onAnswer).toHaveBeenCalledWith([3], { kind: 'none' }))
  },
})
/** One visit was for Mia, the other for Anna. */
export const OneByOne = meta.story({
  play: async ({ userEvent }) => {
    await userEvent.click((await ask(/^Little Oak Clinic/)).getByRole('button', { name: 'One by one' }))
    await waitFor(() => expect(screen.getAllByRole('region', { name: /^Little Oak Clinic/ })).toHaveLength(2))
  },
})
export const Refused = meta.story({
  args: { onAnswer: fn(() => Promise.reject(new Error('Cannot reach Moneta. Start it again from the Start menu, then try again.'))) },
  play: async ({ userEvent }) => {
    const books = await ask(/^Second Page Books/)
    await userEvent.click(books.getByRole('button', { name: 'Does not count' }))
    await userEvent.click(books.getByRole('button', { name: 'Save' }))
    await books.findByRole('alert')
  },
})
export const AllAnswered = meta.story({
  args: { questions: [] },
  play: async () => {
    await screen.findByText('Everything is answered')
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
