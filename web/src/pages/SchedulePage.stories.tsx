import { expect, screen, type within } from 'storybook/test'

import { scheduleFile, scheduleText } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { PrototypeStory } from '#.storybook/PrototypeStory'

const meta = preview.meta({
  title: 'Pages/Schedule',
  component: PrototypeStory,
  parameters: { layout: 'fullscreen', docs: { story: { inline: false, height: '1000px' } } },
  args: { path: '/debts/1/schedule' },
})

const onPhone = { viewport: { value: 'phone' } }
const damaged = new File([scheduleText(';', true)], 'schedule-damaged.csv', { type: 'text/csv' })
const nothing = new File(['Dear client'], 'letter.csv', { type: 'text/csv' })

type Play = { canvas: ReturnType<typeof within>; userEvent: { upload: (field: HTMLElement, file: File) => Promise<void> } }
const choose = async ({ canvas, userEvent }: Play, file = scheduleFile) =>
  userEvent.upload(await canvas.findByLabelText('Payment schedule'), file)

export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** What each column holds, what Moneta reads, and what the debt gets from it. */
export const FromAFile = meta.story({
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent })
    await canvas.findByText('What the debt gets from it')
    await canvas.findByText(/^was €6,152\.39/)
  },
})
export const FromAFileOnPhone = meta.story({
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent })
    await canvas.findByText('What the debt gets from it')
  },
})

/** The first schedule of a debt: after saving its page shows what is paid and what comes. */
export const Save = meta.story({
  args: { path: '/debts/2/schedule' },
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent })
    await userEvent.click(await canvas.findByRole('button', { name: 'Save the schedule' }))
    await screen.findByText('The schedule is saved.')
    await canvas.findByRole('heading', { name: 'Kitchen' })
    await canvas.findByText('Paid off by the schedule')
  },
})

/** A line that cannot be read is left out, and the cell says why. */
export const WithProblems = meta.story({
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent }, damaged)
    await canvas.findByText('1 line cannot be read')
    await expect(canvas.getAllByText('“15 aug” is not a date.')[0]).toBeVisible()
  },
})

/** Without a date nothing can be read. */
export const ColumnMissing = meta.story({
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent })
    await userEvent.click(await canvas.findByLabelText('Due date'))
    await userEvent.click(await screen.findByRole('option', { name: 'Not needed' }))
    await canvas.findByText('Choose which column has the date.')
    await expect(canvas.queryByRole('button', { name: 'Save the schedule' })).not.toBeInTheDocument()
  },
})

export const CannotBeRead = meta.story({
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent }, nothing)
    await canvas.findByText(/^There are no payments in this file/)
  },
})

export const Loading = meta.story({ args: { loading: true } })
export const Failed = meta.story({
  args: { error: 'Cannot reach Moneta. Start it again from the Start menu, then try again.' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole('button', { name: 'Try again' }))
    await canvas.findByText('Where to find it')
  },
})

export const NotSaved = meta.story({
  args: { refuse: 'The schedule was not saved. Please try again.' },
  play: async ({ canvas, userEvent }) => {
    await choose({ canvas, userEvent })
    await userEvent.click(await canvas.findByRole('button', { name: 'Save the schedule' }))
    await canvas.findByText('The schedule was not saved. Please try again.')
  },
})
