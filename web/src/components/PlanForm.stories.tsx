import { useState } from 'react'
import { expect, fn, screen } from 'storybook/test'

import { debtViews, payoff, plan, somePayoff } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { PlanForm } from '@/components/PlanForm'

const open = debtViews.filter((d) => !d.closed)

const meta = preview.meta({
  title: 'Blocks/PlanForm',
  component: PlanForm,
  parameters: { docs: { story: { inline: false, height: '620px' } } },
  args: {
    debts: open,
    plan,
    onChange: fn(),
    payoff: somePayoff,
    changed: false,
    waiting: false,
    onSave: fn(() => Promise.resolve()),
    onReset: fn(),
  },
  render: function Render(args) {
    const [draft, setDraft] = useState(args.plan)
    return (
      <PlanForm
        {...args}
        plan={draft}
        payoff={payoff(open, '2026-12', draft)}
        changed={args.changed || draft !== args.plan}
        onChange={(next) => {
          setDraft(next)
          args.onChange(next)
        }}
        onReset={() => {
          setDraft(args.plan)
          args.onReset()
        }}
      />
    )
  },
})

/** Each way to pay says when the debts are gone and what they cost. */
export const Default = meta.story()
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })

/** Only a plan that was changed can be saved. */
export const Changed = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByLabelText('On top each month')
    await userEvent.clear(field)
    await userEvent.type(field, '300')
    await expect(args.onChange).toHaveBeenLastCalledWith({ strategy: 'rate', extra: 300_00 })
    await userEvent.click(canvas.getByRole('button', { name: 'Save the plan' }))
    await expect(args.onSave).toHaveBeenCalledOnce()
  },
})

/** The dearest one is chosen at first. */
export const OneDebt = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('radio', { name: /^One that you choose/ }))
    await expect(args.onChange).toHaveBeenLastCalledWith({ strategy: 'one', extra: 150_00, debt: 3 })
    await userEvent.click(canvas.getByLabelText('Debt'))
    await userEvent.click(await screen.findByRole('option', { name: 'Car leasing' }))
    await expect(args.onChange).toHaveBeenLastCalledWith({ strategy: 'one', extra: 150_00, debt: 1 })
  },
})

/** The new amounts are on their way. */
export const Waiting = meta.story({ args: { waiting: true, changed: true } })

export const NotAnAmount = meta.story({
  args: { changed: true },
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByLabelText('On top each month')
    await userEvent.clear(field)
    await userEvent.type(field, 'a lot')
    await userEvent.click(canvas.getByRole('button', { name: 'Save the plan' }))
    await canvas.findByRole('alert')
    await expect(args.onSave).not.toHaveBeenCalled()
  },
})

export const NotSaved = meta.story({
  args: { changed: true, onSave: () => Promise.reject(new Error('The plan was not saved. Please try again.')) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Save the plan' }))
    await canvas.findByText('The plan was not saved. Please try again.')
  },
})
