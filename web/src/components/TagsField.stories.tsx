import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { tags as family } from '#.storybook/fakeTags'
import preview from '#.storybook/preview'
import { TagsField } from '@/components/TagsField'

const meta = preview.meta({
  title: 'Components/TagsField',
  component: TagsField,
  parameters: { docs: { story: { inline: false, height: '520px' } } },
  args: {
    label: 'Tags (optional)',
    tags: family,
    value: [2],
    onValueChange: fn(),
    onNew: async (fields) => ({ ...fields, id: 9, payments: 0, rules: 0 }),
  },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    const [tags, setTags] = useState(args.tags)
    return (
      <div className="max-w-sm">
        <TagsField
          {...args}
          tags={tags}
          value={value}
          onValueChange={(next) => {
            setValue(next)
            args.onValueChange(next)
          }}
          onNew={async (fields) => {
            const tag = await args.onNew(fields)
            setTags([...tags, tag])
            return tag
          }}
        />
      </div>
    )
  },
})

export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a tag' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Christmas' }))
    await expect(args.onValueChange).toHaveBeenLastCalledWith([2, 4])
    await userEvent.keyboard('{Escape}')
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “Car”' }))
    await expect(args.onValueChange).toHaveBeenLastCalledWith([4])
  },
})
export const OnPhone = meta.story({ args: { value: [1, 2, 3] }, globals: { viewport: { value: 'phone' } } })
export const Empty = meta.story({ args: { value: [] } })
export const WithHint = meta.story({ args: { hint: 'Added by the rule “Fuel Stop → Fuel”.' } })

/** A new one gets the colour that is used least; nobody has to choose. */
export const NewOne = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a tag' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'Dog{Enter}')
    await canvas.findByRole('button', { name: 'Remove “Dog”' })
    await expect(args.onValueChange).toHaveBeenLastCalledWith([2, 9])
  },
})

export const NotSaved = meta.story({
  args: { onNew: () => Promise.reject(new Error('The tag was not saved. Please try again.')) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Add a tag' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'Dog{Enter}')
    await canvas.findByText('The tag was not saved. Please try again.')
    await waitFor(() => expect(screen.queryByRole('listbox')).not.toBeInTheDocument())
  },
})
