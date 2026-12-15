import { expect, fn, waitFor } from 'storybook/test'

import preview from '#.storybook/preview'
import { SearchField } from '@/components/SearchField'

const meta = preview.meta({
  title: 'Components/SearchField',
  component: SearchField,
  args: { label: 'Search payments', value: '', onValueChange: fn(), className: 'max-w-sm' },
})

/** It tells what to look for once people stop typing, not with every letter. */
export const Default = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('searchbox'), 'fuel')
    await waitFor(() => expect(args.onValueChange).toHaveBeenCalledWith('fuel'))
    await expect(args.onValueChange).toHaveBeenCalledTimes(1)
  },
})

export const Filled = meta.story({
  args: { value: 'fuel' },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Clear' }))
    await expect(canvas.getByRole('searchbox')).toHaveFocus()
    await waitFor(() => expect(args.onValueChange).toHaveBeenCalledWith(''))
  },
})
