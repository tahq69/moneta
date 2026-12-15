import { useState } from 'react'
import { expect, fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { WordsField } from '@/components/WordsField'

const meta = preview.meta({
  title: 'Components/WordsField',
  component: WordsField,
  args: { label: 'Words', words: [], onChange: fn() },
  render: function Render(args) {
    const [words, setWords] = useState(args.words)
    return (
      <div className="max-w-md">
        <WordsField
          {...args}
          words={words}
          onChange={(next) => {
            setWords(next)
            args.onChange(next)
          }}
        />
      </div>
    )
  },
})

export const Empty = meta.story()

/** A word counts while it is typed. Enter makes place for the next one, Backspace takes the last one back. */
export const Typing = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    const field = canvas.getByRole('textbox', { name: 'Words' })
    await userEvent.type(field, 'corner shop')
    await expect(args.onChange).toHaveBeenLastCalledWith(['corner shop'])
    await userEvent.type(field, '{Enter}bakery{Enter}market')
    await expect(args.onChange).toHaveBeenLastCalledWith(['corner shop', 'bakery', 'market'])
    await userEvent.click(canvas.getByRole('button', { name: 'Remove “corner shop”' }))
    await expect(args.onChange).toHaveBeenLastCalledWith(['bakery', 'market'])
    await userEvent.type(field, '{Backspace}')
    await expect(args.onChange).toHaveBeenLastCalledWith(['bakery'])
  },
})

export const Many = meta.story({
  args: { words: ['corner shop', 'bakery on the square', 'market', 'farm', 'grocery', 'fruit and vegetables'] },
})
