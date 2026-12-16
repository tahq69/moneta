import { useState } from 'react'
import { expect, screen, waitFor } from 'storybook/test'

import { scheduleText } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { readSchedule } from '#.storybook/useFakeDebts'
import { ColumnMapper } from '@/components/ColumnMapper'
import { Panel } from '@/components/Panel'
import type { ScheduleRole } from '@/lib/debts'

const roles: { value: ScheduleRole; label: string }[] = [
  { value: 'ignore', label: 'Not needed' },
  { value: 'date', label: 'Due on' },
  { value: 'left', label: 'Left to pay' },
  { value: 'principal', label: 'Off the debt' },
  { value: 'interest', label: 'Interest' },
  { value: 'fee', label: 'Fee' },
  { value: 'total', label: 'Whole payment' },
]

function Example({ text }: { text: string }) {
  const [settings, setSettings] = useState(() => readSchedule(text).settings)
  const { cells, lines } = readSchedule(text, settings)
  return (
    <Panel>
      <ColumnMapper settings={settings} onChange={setSettings} cells={cells} lines={lines} roles={roles} several={['ignore', 'fee']} />
    </Panel>
  )
}

/** For any table in a file: here the schedule of a lender. Statements have a StatementMapper, which asks for more. */
const meta = preview.meta({
  title: 'Blocks/ColumnMapper',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '560px' } } },
  args: { text: scheduleText() },
})

export const Guessed = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** A role is only in one column: here what pays the debt back moves, and its old column is not needed any more. */
export const ChooseARole = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Payment'))
    await userEvent.click(await screen.findByRole('option', { name: 'Off the debt' }))
    await expect(canvas.getByLabelText('Principal')).toHaveTextContent('Not needed')
  },
})

/** Some roles can be in several columns: there are lenders with more than one fee. */
export const SeveralFees = meta.story({
  play: async ({ canvas, userEvent }) => {
    for (const column of ['Payment', 'Interest']) {
      await userEvent.click(canvas.getByLabelText(column))
      await userEvent.click(await screen.findByRole('option', { name: 'Fee' }))
      // The list that closes must be gone before the next one opens.
      await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument())
    }
    await expect(canvas.getByLabelText('Payment')).toHaveTextContent('Fee')
    await expect(canvas.getByLabelText('Interest')).toHaveTextContent('Fee')
  },
})

/** Cells that cannot be read say why. */
export const WithProblems = meta.story({
  args: { text: scheduleText('\t', true) },
  play: async ({ canvas }) => {
    await canvas.findByText('“15 aug” is not a date.')
  },
})
