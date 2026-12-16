import { useState } from 'react'
import { expect } from 'storybook/test'

import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { MoneyRing, type RingPart, type RingWords } from '@/components/MoneyRing'
import { viewCategories } from '@/lib/categories'
import type { Part } from '@/lib/transactions'

const parts: Part[] = [
  { category: category('Housing'), amount: 480_00 },
  { category: 'debts', amount: 145_00 },
  { category: 'savings', amount: 100_00 },
  { category: category('Children'), amount: 60_00 },
]

type Props = { parts?: Part[]; whole?: number; start?: RingPart } & Partial<Pick<RingWords, 'amount' | 'note' | 'bad'>>

function Example({ parts: shown = parts, whole = 1604_25, start, amount = 819_25, note = 'of €1,604.25, payday 3 Dec', bad }: Props) {
  const [chosen, setChosen] = useState(start)
  return (
    <div className="flex max-w-md flex-col gap-4">
      <MoneyRing
        label="What is free, and what is still to pay"
        period="2026-11+"
        parts={shown}
        words={{ whole, title: 'Free until payday', amount, note, bad, share: (percent) => `${percent}% of what is still to pay` }}
        categories={viewCategories(categories, 'en')}
        chosen={chosen}
        onChoose={setChosen}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Blocks/MoneyRing',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '620px' } } },
})

/** The ring of the dashboard and, as MonthSummary, of the transactions: here what is still to pay. The open end is free. */
export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const SavingsChosen = meta.story({
  args: { start: 'savings' },
  play: async ({ canvas }) => {
    await canvas.findByText('13% of what is still to pay')
    await expect(canvas.getByRole('button', { name: /^Savings/ })).toHaveAttribute('aria-pressed', 'true')
  },
})

/** Closed, and in red: there is not enough for all of it. */
export const NotEnough = meta.story({ args: { whole: 620_00, amount: -165_00, note: 'Not enough for everything', bad: true } })

export const NothingToPay = meta.story({ args: { parts: [], amount: 1604_25 } })
