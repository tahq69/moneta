import { useState } from 'react'
import { expect, screen, within } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionFilters } from '@/components/TransactionFilters'
import type { Filters } from '@/lib/transactions'

function Example({ start = {} }: { start?: Filters }) {
  const [filters, setFilters] = useState(start)
  return (
    <div className="max-w-2xl">
      <TransactionFilters
        filters={filters}
        onFilters={setFilters}
        accounts={accounts}
        people={people}
        categories={categories}
        recent={[category('Groceries')]}
        count={12}
      />
    </div>
  )
}

const meta = preview.meta({
  title: 'Blocks/TransactionFilters',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '560px' } } },
})

const onPhone = { viewport: { value: 'phone' } }
const some: Filters = { search: 'card', kind: 'out', account: accounts[0].id, category: category('Subscriptions') }

export const Default = meta.story()
export const SomeAreOn = meta.story({ args: { start: some } })

export const Choose = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/^Kind of payment/))
    await userEvent.click(await screen.findByRole('option', { name: 'Between own accounts' }))
    await expect(canvas.getByLabelText(/^Kind of payment/)).toHaveTextContent('Between own accounts')
  },
})

/** The button says how many are on; the search is always in sight. */
export const OnPhone = meta.story({
  args: { start: some },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters: 3 are on' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters' }))
    await sheet.findByRole('button', { name: 'Show 12 payments' })
  },
})
export const OnPhoneClosed = meta.story({ globals: onPhone })
