import { useState } from 'react'
import { expect } from 'storybook/test'

import { categories, category, overspent, transactions } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { summarize } from '#.storybook/useFakeTransactions'
import { MonthPicker } from '@/components/MonthPicker'
import { MonthSummary, type PartId } from '@/components/MonthSummary'
import { viewCategories } from '@/lib/categories'
import type { Transaction } from '@/lib/transactions'

const views = viewCategories(categories, 'en')
const ofMonth = (list: Transaction[], month: string) => list.filter((x) => x.date.startsWith(month))

type Props = { list?: Transaction[]; start?: PartId; months?: string[] }

function Example({ list = transactions, start, months }: Props) {
  const [chosen, setChosen] = useState(start)
  const [month, setMonth] = useState('2026-11')
  return (
    <div className="flex max-w-md flex-col gap-4">
      {months && <MonthPicker value={month} months={months} onValueChange={setMonth} />}
      <MonthSummary
        month={month}
        summary={summarize(ofMonth(list, month), categories)}
        categories={views}
        chosen={chosen}
        onChoose={setChosen}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Blocks/MonthSummary',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '720px' } } },
})

const isInside = (line: Element, list: Element) =>
  line.getBoundingClientRect().bottom <= Math.ceil(list.getBoundingClientRect().bottom)

const onPhone = { viewport: { value: 'phone' } }

/** The ring is what came in. Its open end is what is left. */
export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** The ring turns the way people go, every part flows to its new place, and the amount counts along. */
export const AnotherMonth = meta.story({
  args: { months: ['2026-10', '2026-11'] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Earlier month' }))
    await expect(await canvas.findByRole('button', { name: /^Housing €571.88/ })).toBeVisible()
    await canvas.findByText('€1,971.76')
  },
})

/** The mouse over a part shows what it is. The text fades, the amount counts, and both come back after it. */
export const MouseOverThePart = meta.story({
  play: async ({ canvas, canvasElement, userEvent }) => {
    const housing = canvasElement.querySelector(`circle[stroke="${views.get(category('Housing'))!.color}"]`)!
    await userEvent.hover(housing)
    await canvas.findByText('27% of what was spent')
    await userEvent.unhover(housing)
    await canvas.findByText('Spent')
    await expect(canvas.queryByText('27% of what was spent')).not.toBeInTheDocument()
  },
})

/** A category opens what is inside it; pressing it again shows the whole month. */
export const ChooseAndBack = meta.story({
  play: async ({ canvas, userEvent }) => {
    const housing = canvas.getByRole('button', { name: /^Housing/ })
    await userEvent.click(housing)
    await canvas.findByRole('button', { name: /^Utilities/ })
    await canvas.findByText('27% of what was spent')
    await userEvent.click(housing)
    await expect(canvas.queryByRole('button', { name: /^Utilities/ })).not.toBeInTheDocument()
    await expect(canvas.getByText('Spent')).toBeVisible()
  },
})

export const Inside = meta.story({ args: { start: category('Utilities') } })

/** Payments of debts are spending too, with a part of their own. Nothing is inside it. */
export const DebtsChosen = meta.story({
  args: { start: 'debts' },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /^Debts/ })).toHaveAttribute('aria-pressed', 'true')
  },
})

/** A small one: the list opens by itself, and the ring shows where it is. */
export const ChosenInTheRest = meta.story({
  args: { start: category('Entertainment') },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /^Entertainment/ })).toHaveAttribute('aria-pressed', 'true')
    await expect(isInside(canvas.getByRole('button', { name: /^Entertainment/ }), canvas.getByRole('list'))).toBe(true)
  },
})

/** Income is not a part of the ring, so the whole month stays. */
export const IncomeChosen = meta.story({
  args: { start: category('Salary') },
  play: async ({ canvas }) => {
    await expect(canvas.getByText('Spent')).toBeVisible()
  },
})

/** More was spent than came in: the ring is closed, and the text is red. */
export const Overspent = meta.story({
  args: { list: overspent },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/more than came in/)).toHaveClass('text-negative')
  },
})
export const NothingCameIn = meta.story({ args: { list: transactions.filter((x) => x.amount < 0) } })

export const NothingSpent = meta.story({ args: { list: transactions.filter((x) => x.amount > 0) } })
