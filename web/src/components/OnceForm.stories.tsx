import { debtViews, payoff, plan, somePayoff } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { OnceForm } from '@/components/OnceForm'
import type { Once } from '@/lib/debts'

const open = debtViews.filter((d) => !d.closed)

const meta = preview.meta({
  title: 'Blocks/OnceForm',
  component: OnceForm,
  parameters: { docs: { story: { inline: false, height: '360px' } } },
  args: {
    plan,
    course: somePayoff.plan,
    from: '2026-12',
    onAsk: (once: Once) => Promise.resolve(payoff(open, '2026-12', plan, once).plan),
  },
})

export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

export const ABonus = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Pay once'), '1500')
    await canvas.findByText(/^Free of debts: .+ 2028\. .+ sooner\./)
  },
})

/** Even with it the interest is more than the payments. */
export const NotEnough = meta.story({
  args: { course: { interest: 0 }, onAsk: () => Promise.resolve({ interest: 0 }) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Pay once'), '100')
    await canvas.findByText('It helps, but the debts would still never end.')
  },
})

export const NoAnswer = meta.story({
  args: { onAsk: () => Promise.reject(new Error('Cannot reach Moneta. Start it again from the Start menu, then try again.')) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText('Pay once'), '100')
    await canvas.findByRole('alert')
  },
})
