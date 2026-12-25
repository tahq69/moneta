import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { SelectionBar } from '@/components/SelectionBar'

const meta = preview.meta({
  title: 'Blocks/SelectionBar',
  component: SelectionBar,
  args: { count: 3, sorting: false, tagging: false, onAll: fn(), onCategory: fn(), onTags: fn(), onClose: fn() },
  render: (args) => (
    <div className="max-w-3xl px-2">
      <SelectionBar {...args} />
    </div>
  ),
})

const onPhone = { viewport: { value: 'phone' } }

export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Category' }))
    await expect(args.onCategory).toHaveBeenCalledOnce()
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await expect(args.onTags).toHaveBeenCalledOnce()
  },
})
export const OnPhone = meta.story({ globals: onPhone })

/** Before the first one is chosen it says what to do. */
export const NothingChosen = meta.story({ args: { count: 0 } })
export const NothingChosenOnPhone = meta.story({ args: { count: 0 }, globals: onPhone })
export const AllChosen = meta.story({ args: { count: 48, onAll: undefined } })
