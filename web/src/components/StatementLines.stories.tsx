import preview from '#.storybook/preview'
import { Panel } from '@/components/Panel'
import { StatementLines } from '@/components/StatementLines'
import type { StatementLine } from '@/lib/imports'

const lines: StatementLine[] = [
  { line: 2, status: 'known', date: '2026-10-31', who: 'Harbour Energy', description: 'Electricity', amount: -64_12 },
  { line: 3, status: 'new', date: '2026-11-03', who: 'Northwind Ltd', description: 'Salary', amount: 1480_00 },
  { line: 4, status: 'new', date: '2026-11-04', who: 'Corner Shop', description: 'Card payment', amount: -32_75 },
  { line: 5, status: 'new', date: '2026-11-05', description: 'Cash withdrawal', amount: -50_00, fee: 1_50 },
  { line: 6, status: 'problem', who: 'Corner Shop', problem: '“9 nov” is not a date.', column: 0 },
  { line: 7, status: 'skipped', description: 'Turnover', problem: 'It says “82”.' },
]

const meta = preview.meta({
  title: 'Blocks/StatementLines',
  component: StatementLines,
  decorators: [(Story) => <Panel className="max-w-2xl">{Story()}</Panel>],
  args: { lines },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const NotReadable = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /Not readable/ }))
    await canvas.findByText('“9 nov” is not a date.')
  },
})
export const Nothing = meta.story({ args: { lines: [] } })
