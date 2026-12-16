import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import { accounts } from '#.storybook/fakeHousehold'
import { quietYear, savingsYears, thinYear } from '#.storybook/fakeSavings'
import preview from '#.storybook/preview'
import { SavingsChart } from '@/components/SavingsChart'
import { monthsOf, savingsAccounts, type SavingsYear } from '@/lib/savings'

const pots = new Set(savingsAccounts(accounts).map((a) => a.id))
const of = ({ year, moves }: SavingsYear, view = pots) => ({ year, months: monthsOf(moves, pots, view) })

const meta = preview.meta({
  title: 'Blocks/SavingsChart',
  component: SavingsChart,
  args: { ...of(savingsYears[0]), onChoose: fn() },
  render: function Render(args) {
    const [chosen, setChosen] = useState(args.chosen)
    return (
      <div className="max-w-md">
        <SavingsChart
          {...args}
          chosen={chosen}
          onChoose={(month) => {
            setChosen(month)
            args.onChoose(month)
          }}
        />
      </div>
    )
  },
})

/** The numbers are about the year, until a month is pointed at or chosen. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const july = canvas.getByRole('button', { name: 'July 2026: Paid in €140.00, Taken out €600.00' })
    await userEvent.click(july)
    await expect(args.onChoose).toHaveBeenLastCalledWith(7)
    await expect(july).toHaveAttribute('aria-pressed', 'true')
    await canvas.findByText('€600.00', { selector: 'dd' })
    await userEvent.click(july)
    await expect(args.onChoose).toHaveBeenLastCalledWith(undefined)
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const OneMonth = meta.story({ args: { chosen: 10 } })

/** For those who like numbers, and for screen readers. */
export const AsTable = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show as a table' }))
    await expect(canvas.getByRole('row', { name: /^October 2026/ })).toHaveTextContent('€190.00€300.00')
  },
})

/** Moves between savings are in the table, and not in the bars. */
export const OnePot = meta.story({
  args: of(savingsYears[0], new Set([6])),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show as a table' }))
    await canvas.findByRole('columnheader', { name: 'Moved from other savings' })
  },
})

export const OnlyPaidIn = meta.story({ args: of(savingsYears[1]) })
export const MostlyTakenOut = meta.story({ args: of(thinYear) })
export const NothingHappened = meta.story({ args: of(quietYear) })
