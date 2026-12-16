import { useState } from 'react'
import { expect, fireEvent } from 'storybook/test'

import preview from '#.storybook/preview'
import { ForecastChart } from '@/components/ForecastChart'
import { TogglePill } from '@/components/TogglePill'
import { SPANS } from '@/lib/forecast'

/** A salary every 30 days from day 15, the rent a week later, and something small every five days. */
const balances = (start: number, salary = 1480_00) =>
  Array.from({ length: 91 }).reduce<number[]>((all, _, day) => {
    if (day === 0) return [start]
    const change = (day % 30 === 15 ? salary : 0) - (day % 30 === 22 ? 620_00 : 0) - (day % 5 === 0 ? 95_00 : 0)
    return [...all, all[day - 1] + change]
  }, [])

type Props = { start: number; salary?: number; color?: string; choose?: boolean }

function Example({ start, salary, color = 'var(--series-1)', choose }: Props) {
  const [days, setDays] = useState<number>(30)
  return (
    <div className="flex max-w-md flex-col gap-6">
      {choose && (
        <div className="flex gap-2">
          {SPANS.map((span) => (
            <TogglePill key={span} pressed={span === days} onClick={() => setDays(span)}>
              {String(span)}
            </TogglePill>
          ))}
        </div>
      )}
      <ForecastChart
        label="How much money there will be"
        today="2026-11-18"
        balances={balances(start, salary)}
        days={days}
        paydays={salary === 0 ? [] : ['2026-12-03', '2027-01-02', '2027-02-01']}
        color={color}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Components/ForecastChart',
  component: Example,
  args: { start: 1240_00 },
})

/** The dot waits at the lowest point. Fingers and arrow keys go from day to day. */
export const Default = meta.story({
  play: async ({ canvas }) => {
    const chart = canvas.getByRole('slider', { name: 'How much money there will be' })
    await expect(chart).toHaveAttribute('aria-valuetext', 'Saturday 28 November: €1,050.00')
    await fireEvent.change(chart, { target: { value: '15' } })
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** With more days the line draws itself together, and paydays come in from the side. */
export const MoreDays = meta.story({
  args: { choose: true },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: '90' }))
    await expect(canvas.getByRole('slider')).toHaveAttribute('max', '90')
  },
})

/** Below zero everything is red. */
export const BelowZero = meta.story({ args: { start: 40_00 } })
export const BelowZeroAllTheTime = meta.story({ args: { start: -140_00, salary: 0 } })

/** One account, in the colour of its owner. */
export const OfOneAccount = meta.story({ args: { color: 'var(--series-5)' } })
export const InRussian = meta.story({ globals: { language: 'ru' } })
