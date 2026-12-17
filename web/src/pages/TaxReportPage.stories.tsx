import { expect, screen, waitFor, within } from 'storybook/test'

import { quietYear } from '#.storybook/fakeSavings'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

// A prototype on invented data: everything can be pressed, and the payments and categories are there too.
const meta = preview.meta({
  title: 'Pages/Tax refund',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1300px' } } },
  args: { path: '/reports/tax/2026' },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Tax refund', level: 2 })
  },
})

const onPhone = { viewport: { value: 'phone' } }
const questions = /^\d+ questions?/

/** What could come back, what counts for whom, and the payments behind it. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const people = within(await canvas.findByRole('list', { name: 'What counts for each person' }))
    // The policy of Mia: it is hers, but Anna pays for it. Each payment is there only once.
    await expect(people.getByRole('button', { name: /^Anna/ })).toHaveTextContent('Pension funds, life insurance: €1,090.00 of €4,000.00')
    await expect(people.getByRole('button', { name: /^Jānis/ })).toHaveTextContent('Another €205.00 is over the limit')
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** The declaration of one person after the other. Pressing the same person again shows everybody. */
export const OnePerson = meta.story({
  play: async ({ canvas, userEvent }) => {
    const people = within(await canvas.findByRole('list', { name: 'What counts for each person' }))
    await userEvent.click(people.getByRole('button', { name: /^Mia/ }))
    await canvas.findByRole('button', { name: 'Show everybody' })
    await expect(canvas.queryByRole('button', { name: /^Good Health Insurance/ })).not.toBeInTheDocument()
    await canvas.findAllByRole('button', { name: /^Music School No 3/ })
  },
})
export const OnePersonOnPhone = meta.story({ args: { path: '/reports/tax/2026?person=3' }, globals: onPhone })

/** It can be handed in now. */
export const YearBefore = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Year before' }))
    await canvas.findByText('The declaration for 2025 can be handed in now. There are three years for it.')
    await canvas.findByRole('button', { name: /^Riverside College/ })
  },
})

/** An answer puts the payments into the report at once, and can be taken back. */
export const AnswerQuestions = meta.story({
  play: async ({ canvas, userEvent }) => {
    const row = await canvas.findByRole('button', { name: questions })
    const before = Number.parseInt(row.textContent!)
    await userEvent.click(row)
    const clinic = within(await screen.findByRole('region', { name: /^Little Oak Clinic/ }))
    await userEvent.click(clinic.getByRole('button', { name: 'Mia' }))
    await userEvent.click(clinic.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(screen.queryByRole('region', { name: /^Little Oak Clinic/ })).not.toBeInTheDocument())
    await screen.findByText('Health: counts for Mia.')
    await userEvent.click(screen.getByRole('button', { name: 'Close' }))
    await waitFor(() => expect(canvas.getByRole('button', { name: questions })).toHaveTextContent(`${before - 1} question`))
    await expect(canvas.getAllByRole('button', { name: /^Little Oak Clinic/ })).toHaveLength(2)
    await userEvent.click(screen.getByRole('button', { name: 'Undo' }))
    await waitFor(() => expect(canvas.getByRole('button', { name: questions })).toHaveTextContent(`${before} question`))
  },
})

/** What does not count leaves the report. */
export const LeaveOut = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Good Health Insurance/ }))
    await userEvent.click(await screen.findByLabelText('What it counts as'))
    await userEvent.click(await screen.findByRole('option', { name: 'Does not count' }))
    await userEvent.click(screen.getByRole('button', { name: 'Save' }))
    await waitFor(() => expect(canvas.queryByRole('button', { name: /^Good Health Insurance/ })).not.toBeInTheDocument())
    await screen.findByText('It does not count for the tax refund.')
  },
})

/** The invoice is in the file of the bank: one press opens its month in the transactions. */
export const SeeThePayment = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Good Health Insurance/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'See the payment' }))
    await canvas.findByRole('heading', { name: 'Transactions' })
    await canvas.findByRole('button', { name: /^Good Health Insurance/ })
  },
})

export const HowToGetItBack = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'How to get it back' }))
    await screen.findByRole('dialog', { name: 'How to get it back' })
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: /^Good Health Insurance/ }))
    await userEvent.click(await screen.findByRole('button', { name: 'Save' }))
    await screen.findByRole('alert')
  },
})

/** A new year has begun, and no update with its rules has come yet. */
export const RulesOfTheYearBefore = meta.story({
  args: { taxRules: 2025 },
  play: async ({ canvas }) => {
    await canvas.findByText('The rules for 2026 are not here yet')
  },
})

/** After three years the money is lost. */
export const TooLate = meta.story({
  args: { today: '2030-01-15', path: '/reports/tax/2025' },
  play: async ({ canvas }) => {
    await canvas.findByText(/^It is too late for 2025/)
  },
})

export const Empty = meta.story({
  args: { transactions: [], earlier: [], savings: [quietYear] },
  play: async ({ canvas }) => {
    await canvas.findByText('Nothing counts for 2026 yet')
  },
})
export const EmptyOnPhone = Empty.extend({ globals: onPhone })

export const InLatvian = meta.story({
  globals: { language: 'lv' },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Nodokļu atmaksa', level: 2 })
  },
})
export const InRussianOnPhone = meta.story({
  globals: { language: 'ru', ...onPhone },
  play: async ({ canvas }) => {
    await canvas.findByRole('heading', { name: 'Возврат налога', level: 2 })
  },
})

export const Loading = meta.story({
  args: { loading: true },
  play: async ({ canvas }) => {
    await canvas.findByRole('status', { name: 'Loading…' })
  },
})
export const NotLoaded = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas }) => {
    await canvas.findByRole('alert')
  },
})
