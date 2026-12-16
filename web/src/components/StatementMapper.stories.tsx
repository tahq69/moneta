import { useState } from 'react'
import { expect, screen } from 'storybook/test'

import { files, formats, guess, readLines, splitCells } from '#.storybook/fakeStatements'
import preview from '#.storybook/preview'
import { StatementMapper } from '@/components/StatementMapper'
import { Panel } from '@/components/Panel'
import type { FormatSettings } from '@/lib/imports'

function Example({ text, start }: { text: string; start: FormatSettings }) {
  const [settings, setSettings] = useState(start)
  const cells = splitCells(text, settings.separator)
  const { lines } = readLines(cells, settings, () => false)
  return (
    <Panel>
      <StatementMapper settings={settings} onChange={setSettings} cells={cells} lines={lines} />
    </Panel>
  )
}

const unknown = await files.unknown.text()
const damaged = await files.damaged.text()

const meta = preview.meta({
  title: 'Blocks/StatementMapper',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '640px' } } },
  args: { text: unknown, start: guess(unknown) },
})

export const Guessed = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** A role is only in one column: here the amount moves, and its old column is not needed any more. */
export const ChooseARole = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Balance'))
    await userEvent.click(await screen.findByRole('option', { name: 'Money in' }))
    await expect(canvas.getByLabelText('Credit')).toHaveTextContent('Not needed')
  },
})

/** Cells that cannot be read say why. */
export const WithProblems = meta.story({
  args: { text: damaged, start: formats[0].settings },
  play: async ({ canvas }) => {
    await canvas.findByText('“9 nov” is not a date.')
  },
})

/** Which lines are payments, and which hold the balances. */
export const SpecialLines = meta.story({
  args: { text: damaged, start: formats[0].settings },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Some lines are not payments'))
    await expect(canvas.getByLabelText('Payments are told by')).toHaveTextContent('Row type')
  },
})
