import { useState } from 'react'
import { expect, screen, within } from 'storybook/test'

import preview from '#.storybook/preview'
import { MonthPicker } from '@/components/MonthPicker'

const some = ['2025-11', '2025-12', '2026-01', '2026-03', '2026-04']

function Example({ start = '2026-03', months = some, single }: { start?: string; months?: string[]; single?: boolean }) {
  const [month, setMonth] = useState(start)
  return <MonthPicker value={month} months={months} onValueChange={setMonth} single={single} />
}

const meta = preview.meta({
  title: 'Components/MonthPicker',
  component: Example,
  parameters: { layout: 'centered', docs: { story: { inline: false, height: '420px' } } },
})

/** The arrows jump over months without payments. */
export const Default = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Earlier month' }))
    await canvas.findByRole('button', { name: 'January 2026' })
  },
})

export const Newest = meta.story({
  args: { start: '2026-04' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: 'Later month' })).toBeDisabled()
  },
})

export const OnlyOneMonth = meta.story({ args: { start: '2026-04', months: ['2026-04'] } })

/** Months without payments cannot be chosen. */
export const Open = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'March 2026' }))
    const list = within(await screen.findByRole('dialog'))
    await expect(list.getByRole('button', { name: 'Feb 2026' })).toBeDisabled()
  },
})

export const AnotherYear = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'March 2026' }))
    const list = within(await screen.findByRole('dialog'))
    await userEvent.click(list.getByRole('button', { name: 'Earlier year' }))
    await userEvent.click(await list.findByRole('button', { name: 'Dec 2025' }))
    await canvas.findByRole('button', { name: 'December 2025' })
  },
})

export const AllMonths = meta.story({
  args: { start: 'all' },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'All months' }))
    const list = within(await screen.findByRole('dialog'))
    await expect(list.getByRole('button', { name: 'All months' })).toHaveAttribute('aria-pressed', 'true')
  },
})

/** The year in the list is a button, and can be reached and pressed with the keyboard. */
export const ChooseAYear = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'March 2026' }))
    const list = within(await screen.findByRole('dialog'))
    const year = list.getByRole('button', { name: 'All of 2026' })
    year.focus()
    await userEvent.keyboard('{Enter}')
    await canvas.findByRole('button', { name: '2026' })
    await expect(canvas.getByRole('button', { name: 'Later year' })).toBeDisabled()
  },
})

/** With a year chosen the arrows go from year to year, and jump over years without payments. */
export const WholeYear = meta.story({
  args: { start: '2025', months: ['2023-05', '2025-11', '2025-12', '2026-01'] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Earlier year' }))
    await userEvent.click(await canvas.findByRole('button', { name: '2023' }))
    const list = within(await screen.findByRole('dialog'))
    await expect(list.getByRole('button', { name: 'All of 2023' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(list.getByRole('button', { name: 'Later year' }))
    await expect(await list.findByRole('button', { name: 'All of 2024' })).toBeDisabled()
  },
})

/** Where only one month makes sense. */
export const Single = meta.story({
  args: { single: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'March 2026' }))
    const list = within(await screen.findByRole('dialog'))
    await expect(list.queryByRole('button', { name: 'All months' })).not.toBeInTheDocument()
    await expect(list.queryByRole('button', { name: 'All of 2026' })).not.toBeInTheDocument()
  },
})

export const InLatvian = meta.story({ globals: { language: 'lv' } })
export const InRussian = meta.story({ globals: { language: 'ru' } })
