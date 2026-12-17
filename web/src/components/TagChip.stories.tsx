import { expect, fn } from 'storybook/test'

import { tags } from '#.storybook/fakeTags'
import preview from '#.storybook/preview'
import { TagChip, TagChips } from '@/components/TagChip'

const meta = preview.meta({
  title: 'Components/TagChip',
  component: TagChip,
  args: { tag: tags[0] },
  render: (args) => (
    <div className="max-w-60">
      <TagChip {...args} />
    </div>
  ),
})

export const Default = meta.story()
export const LongName = meta.story({ args: { tag: { ...tags[2], name: 'The house of the grandparents by the sea' } } })

/** Every colour there is, with text that can be read on it. */
export const Colours = meta.story({
  render: () => <TagChips tags={Array.from({ length: 8 }, (_, i) => ({ name: `Tag ${i + 1}`, color: i + 1 }))} all />,
})

/** In a form it is as large as a thumb needs. */
export const CanBeRemoved = meta.story({
  args: { onRemove: fn() },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “Vacation 2026”' }))
    await expect(args.onRemove).toHaveBeenCalledOnce()
  },
})
export const LongNameCanBeRemoved = meta.story({
  args: { tag: { ...tags[2], name: 'The house of the grandparents by the sea' }, onRemove: fn() },
})

/** A line of a list names three; screen readers get all names. */
export const TooManyForALine = meta.story({
  render: () => <TagChips tags={tags} />,
  play: async ({ canvas }) => {
    await canvas.findByText(/: Christmas, Kitchen renovation, Garden/)
  },
})
