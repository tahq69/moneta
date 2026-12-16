import { useState } from 'react'
import { expect, fn, screen } from 'storybook/test'

import { debtViews } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { DebtField } from '@/components/DebtField'

const meta = preview.meta({
  title: 'Components/DebtField',
  component: DebtField,
  parameters: { docs: { story: { inline: false, height: '360px' } } },
  args: { label: 'Debt', debts: debtViews, value: 1, onValueChange: fn() },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return (
      <div className="max-w-xs">
        <DebtField
          {...args}
          value={value}
          onValueChange={(debt) => {
            setValue(debt)
            args.onValueChange(debt)
          }}
        />
      </div>
    )
  },
})

export const Default = meta.story()
export const NotChosen = meta.story({ args: { value: undefined, error: 'Choose which debt it pays back.' } })

/** Debts that are paid off come last. */
export const Open = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Debt'))
    const options = await screen.findAllByRole('option')
    await expect(options.at(-1)).toHaveTextContent('Phones')
    await userEvent.click(screen.getByRole('option', { name: 'Kitchen' }))
    await expect(args.onValueChange).toHaveBeenCalledWith(2)
  },
})

/** For a rule: the payment itself tells which debt it is. */
export const ByContractNumber = meta.story({
  args: { reference: true, value: 'reference' },
  play: async ({ canvas }) => {
    await expect(canvas.getByLabelText('Debt')).toHaveTextContent('Debt by its contract number')
  },
})
