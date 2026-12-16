import { somePayoff } from '#.storybook/fakeDebts'
import preview from '#.storybook/preview'
import { DebtYears } from '@/components/DebtYears'
import { yearsOf } from '@/lib/debts'

const { plan, baseline } = somePayoff

const meta = preview.meta({
  title: 'Components/DebtYears',
  component: DebtYears,
  args: { years: yearsOf(plan.months) },
  render: (args) => (
    <div className="max-w-md">
      <DebtYears {...args} />
    </div>
  ),
})

/** What is paid and what is left, year by year. */
export const Default = meta.story()

const compared = { years: yearsOf(plan.months, baseline.months), other: 'Without the plan' }
/** Beside another way to pay: the slower one has more years. */
export const Compared = meta.story({ args: compared })
export const ComparedOnPhone = meta.story({ args: compared, globals: { viewport: { value: 'phone' } } })
