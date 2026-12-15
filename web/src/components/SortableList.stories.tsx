import { useState } from 'react'
import { expect, fn, screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { ListRow } from '@/components/ListRow'
import { SortableList } from '@/components/SortableList'
import { moveItem } from '@/lib/rules'

type Item = { id: number; name: string }
const items: Item[] = ['Corner Shop', 'Fuel Stop', 'Quick Net', 'Harbour Energy'].map((name, id) => ({ id: id + 1, name }))

const meta = preview.meta({
  title: 'Components/SortableList',
  component: SortableList<Item>,
  args: {
    items,
    nameOf: (item: Item) => item.name,
    onMove: fn(),
    children: (item: Item, place: number) => (
      <div className="px-3">
        <ListRow title={item.name} detail={`Number ${place + 1}`} />
      </div>
    ),
  },
  render: function Render(args) {
    const [list, setList] = useState(args.items)
    return (
      <div className="max-w-md pl-3">
        <SortableList
          {...args}
          items={list}
          onMove={(from, to) => {
            setList(moveItem(list, from, to))
            args.onMove(from, to)
          }}
        />
      </div>
    )
  },
})

/** Drag a line by its handle. With the keyboard: Space, the arrow keys, Space. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    canvas.getByRole('button', { name: 'Move “Corner Shop”' }).focus()
    await userEvent.keyboard(' ')
    await screen.findByText('“Corner Shop” is taken. It is number 1 of 4.')
    await userEvent.keyboard('{ArrowDown}')
    await screen.findByText('“Corner Shop” is now number 2 of 4.')
    await userEvent.keyboard(' ')
    await screen.findByText('“Corner Shop” is put down as number 2 of 4.')
    await expect(args.onMove).toHaveBeenCalledWith(0, 1)
  },
})

/** While only some items are shown, their order means nothing. */
export const Fixed = meta.story({ args: { fixed: true } })
