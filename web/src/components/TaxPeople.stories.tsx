import { expect, fn } from 'storybook/test'

import { people } from '#.storybook/fakeHousehold'
import { taxLimits } from '#.storybook/fakeTax'
import preview from '#.storybook/preview'
import { TaxPeople } from '@/components/TaxPeople'
import type { TaxPerson } from '@/lib/tax'

const none: Omit<TaxPerson, 'person'> = { payments: [], sums: {}, earlier: 0, joint: 0, savings: 0, next: 0 }
const anna: TaxPerson = { ...none, person: 1, sums: { donation: 50_00, health: 322_00, life: 1090_00 }, earlier: 340_00, joint: 600_00, savings: 1090_00, next: 112_00 }
const mia: TaxPerson = { ...none, person: 3, sums: { learning: 240_00 }, joint: 240_00 }

const meta = preview.meta({
  title: 'Blocks/TaxPeople',
  component: TaxPeople,
  args: { taxes: [anna, mia], people, limits: taxLimits(2026), onChoose: fn() },
})

/** A limit belongs to the person it was for, so each has bars of their own. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await canvas.findByText('Another €112.00 is over the limit and counts in the next three years.')
    await userEvent.click(canvas.getByRole('button', { name: /^Mia/ }))
    await expect(args.onChoose).toHaveBeenCalledWith(3)
  },
})
/** Pressing the chosen one again shows everybody. */
export const OneChosen = meta.story({
  args: { chosen: 3 },
  play: async ({ args, canvas, userEvent }) => {
    const button = canvas.getByRole('button', { name: /^Mia/ })
    await expect(button).toHaveAttribute('aria-pressed', 'true')
    await userEvent.click(button)
    await expect(args.onChoose).toHaveBeenCalledWith(undefined)
  },
})
export const OnPhone = meta.story({ globals: { viewport: { value: 'phone' } } })
export const InRussianOnPhone = meta.story({ globals: { language: 'ru', viewport: { value: 'phone' } } })
