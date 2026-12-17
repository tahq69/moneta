import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { AttentionList } from '@/components/AttentionList'
import type { Attention } from '@/lib/dashboard'

const NAMES = ['', 'Anna Swedbank Checking', 'Anna Swedbank Savings', '', 'Jānis SEB Checking']

/** One of each kind, in the order of their weight. */
const all: Attention[] = [
  { kind: 'below', account: 1, from: '2026-11-28', low: { amount: -84_20, date: '2026-12-02' } },
  { kind: 'late', name: 'Rent', date: '2026-11-10', series: 1 },
  { kind: 'balance', account: 4, difference: -45_00 },
  { kind: 'backup', problem: 'folder' },
  { kind: 'old', since: '2026-10-30' },
  { kind: 'unsorted', count: 12 },
  { kind: 'transfers', count: 2 },
  { kind: 'cash', count: 1 },
  { kind: 'loan', reference: 'QL-9032', lender: 'Quick Loan Ltd' },
  { kind: 'price', count: 1 },
  { kind: 'stopped', count: 1 },
  { kind: 'savings', count: 1 },
  { kind: 'recurring', count: 3 },
  { kind: 'rules', count: 2 },
]

const meta = preview.meta({
  title: 'Blocks/AttentionList',
  component: AttentionList,
  args: { items: all, today: '2026-11-18', accountOf: (id) => NAMES[id], onOpen: fn() },
  render: (args) => (
    <div className="max-w-2xl">
      <AttentionList {...args} />
    </div>
  ),
})

/** Missing money comes first. The rest waits behind one press, so that the list never looks like a lot of work. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(4)
    await userEvent.click(canvas.getByRole('button', { name: /^Rent is not here yet/ }))
    await expect(args.onOpen).toHaveBeenCalledWith(all[1])
  },
})
export const Everything = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show 10 more' }))
    await expect(canvas.getAllByRole('listitem')).toHaveLength(14)
  },
})
export const EverythingOnPhone = meta.story({ ...Everything.input, globals: { viewport: { value: 'phone' } } })

/** Already below zero today. */
export const BelowNow = meta.story({
  args: { items: [{ kind: 'below', account: 4, from: '2026-11-18', low: { amount: -115_20, date: '2026-11-28' } }] },
})

/** One more than fits needs no button. */
export const Five = meta.story({
  args: { items: all.slice(0, 5) },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole('listitem')).toHaveLength(5)
  },
})

export const Nothing = meta.story({ args: { items: [] } })
export const EverythingInLatvian = meta.story({ args: { items: all.slice(0, 5) }, globals: { language: 'lv' } })
