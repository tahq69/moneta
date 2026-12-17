import { useState } from 'react'
import { expect, screen, within } from 'storybook/test'

import { accounts, people } from '#.storybook/fakeHousehold'
import { tags } from '#.storybook/fakeTags'
import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { TransactionFilters } from '@/components/TransactionFilters'
import type { Tag } from '@/lib/tags'
import type { Filters } from '@/lib/transactions'

function Example({ start = {}, tags }: { start?: Filters; tags?: Tag[] }) {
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
        tags={tags}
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

/** Only a family that has tags can look for one. Archived ones are there too: the trip of last year. */
export const WithTags = meta.story({
  args: { tags },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText(/^Tag/))
    await screen.findByRole('option', { name: 'Kitchen renovation' })
    await userEvent.click(screen.getByRole('option', { name: 'Vacation 2026' }))
    await expect(canvas.getByLabelText(/^Tag/)).toHaveTextContent('Vacation 2026')
  },
})
export const WithTagsOnPhone = meta.story({
  args: { tags, start: { tag: 1 } },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters: 1 is on' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters' }))
    await expect(sheet.getByLabelText(/^Tag/)).toHaveTextContent('Vacation 2026')
  },
})
