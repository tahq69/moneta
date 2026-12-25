import { useState } from 'react'
import { expect, screen, waitFor, within } from 'storybook/test'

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
const some: Filters = { search: 'card', kind: 'out', account: [accounts[0].id], category: category('Subscriptions') }

export const Default = meta.story()

/** The size counts, not the direction: from 1.00 to 50.00 has both money in and money out. */
export const Amounts = meta.story({ args: { start: { amountFrom: 100, amountTo: 50_00 } } })
export const AmountsOnPhone = meta.story({
  args: { start: { amountFrom: 100 } },
  globals: onPhone,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Filters: 1 is on' }))
    const sheet = within(await screen.findByRole('dialog', { name: 'Filters' }))
    await expect(sheet.getByLabelText('Amount from')).toHaveValue('1.00')
  },
})
export const AmountsTheWrongWayRound = meta.story({
  args: { start: { amountFrom: 50_00, amountTo: 10_00 } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
    await expect(canvas.getByText(/^This is less than/)).toBeVisible()
  },
})
/** Closed, the row says which are on. */
export const SomeAreOn = meta.story({
  args: { start: some },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole('button', { name: /^Filters.*Money out/ })).toHaveAttribute('aria-expanded', 'false')
  },
})
export const Open = meta.story({
  args: { start: some },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
    await expect(canvas.getByLabelText('Amount from')).toBeVisible()
  },
})

export const Choose = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
    await userEvent.click(canvas.getByLabelText(/^Kind of payment/))
    await userEvent.click(await screen.findByRole('option', { name: 'Between own accounts' }))
    await expect(canvas.getByLabelText(/^Kind of payment/)).toHaveTextContent('Between own accounts')
  },
})

/** Several accounts have ticks; the list stays open, and the field says how many are ticked. */
export const SeveralAccounts = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
    await userEvent.click(canvas.getByLabelText(/^Account/))
    const [first, second] = await screen.findAllByRole('option')
    await userEvent.click(first)
    await userEvent.click(second)
    await expect(first).toHaveAttribute('aria-selected', 'true')
    await expect(second).toHaveAttribute('aria-selected', 'true')
    await userEvent.keyboard('{Escape}')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
    await expect(canvas.getByLabelText(/^Account/)).toHaveTextContent('2 accounts')
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
    await expect(canvas.getByRole('button', { name: /^Filters.*2 accounts/ })).toBeVisible()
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
    await userEvent.click(canvas.getByRole('button', { name: /^Filters/ }))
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
