import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { categories, category } from '#.storybook/fakeTransactions'
import preview from '#.storybook/preview'
import { type CategoryChoice, CategoryPicker } from '@/components/CategoryPicker'
import { Button } from '@/components/ui/button'
import type { CategoryKind } from '@/lib/categories'

type Props = {
  value?: CategoryChoice
  recent?: number[]
  first?: CategoryKind
  only?: CategoryKind
  filter?: boolean
  onChoose: (category: CategoryChoice) => void
}

function Example(props: Props) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button ref={setButton} variant="outline" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        Change
      </Button>
      <CategoryPicker
        open={open}
        onClose={() => setOpen(false)}
        anchor={button}
        categories={categories}
        about="Old Town Bistro · -€38.20"
        {...props}
      />
    </>
  )
}

const meta = preview.meta({
  title: 'Blocks/CategoryPicker',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '620px' } } },
  args: { recent: ['Groceries', 'Fuel'].map(category), onChoose: fn() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
    await screen.findByRole('listbox')
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** The last used ones come first: most payments go to the same few categories. */
export const Default = meta.story()
export const OnPhone = meta.story({ globals: onPhone })

/** The chosen one has a tick. */
export const Chosen = meta.story({ args: { value: category('Housing'), recent: [] } })

/** A search looks at the names in all languages, with or without the marks over letters. */
export const Search = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
    const search = await screen.findByRole('combobox', { name: 'Search categories' })
    await userEvent.type(search, 'partika')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    await userEvent.keyboard('{Enter}')
    await expect(args.onChoose).toHaveBeenCalledWith(category('Groceries'))
    await waitFor(() => expect(canvas.getByRole('button', { name: 'Change' })).toHaveFocus())
  },
})

const nothing = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search categories' }), 'unicorn')
    await waitFor(() => expect(screen.queryByRole('option')).not.toBeInTheDocument())
  },
})
export const NothingFound = nothing
export const NothingFoundOnPhone = nothing.extend({ globals: onPhone })

/** Money that came in starts with the income. */
export const IncomeFirst = meta.story({ args: { recent: [], first: 'income' } })

export const OnlyIncome = meta.story({ args: { only: 'income' } })

/** A list can also show all, and what has no category yet. */
export const ForAFilter = meta.story({
  args: { filter: true, value: 'all' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Change' }))
    await userEvent.click(await screen.findByRole('option', { name: 'No category yet' }))
    await expect(args.onChoose).toHaveBeenCalledWith('none')
  },
})
