import { useState } from 'react'
import { expect, fn, screen, waitFor } from 'storybook/test'

import { tags as family } from '#.storybook/fakeTags'
import preview from '#.storybook/preview'
import { TagPicker } from '@/components/TagPicker'
import { Button } from '@/components/ui/button'
import type { Tag } from '@/lib/tags'

type Props = {
  tags?: Tag[]
  value?: number[]
  some?: number[]
  onToggle: (tag: number, on: boolean) => void
  onCreate: (name: string) => void
}

function Example({ tags = family, value: start = [], onToggle, onCreate, ...props }: Props) {
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [open, setOpen] = useState(false)
  const [value, setValue] = useState(start)
  return (
    <>
      <Button ref={setButton} variant="outline" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>
        Tags
      </Button>
      <TagPicker
        open={open}
        onClose={() => setOpen(false)}
        anchor={button}
        tags={tags}
        value={value}
        about="Fuel Stop 24 · -€61.74"
        onToggle={(tag, on) => {
          setValue(on ? [...value, tag] : value.filter((id) => id !== tag))
          onToggle(tag, on)
        }}
        onCreate={onCreate}
        {...props}
      />
    </>
  )
}

const meta = preview.meta({
  title: 'Blocks/TagPicker',
  component: Example,
  parameters: { docs: { story: { inline: false, height: '520px' } } },
  args: { onToggle: fn(), onCreate: fn() },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await screen.findByRole('listbox')
  },
})

const onPhone = { viewport: { value: 'phone' } }

/** It stays open: a payment can have several. Archived ones are not offered. */
export const Default = meta.story({
  args: { value: [2] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await userEvent.click(await screen.findByRole('option', { name: 'Mia' }))
    await expect(args.onToggle).toHaveBeenLastCalledWith(3, true)
    await userEvent.click(screen.getByRole('option', { name: 'Car' }))
    await expect(args.onToggle).toHaveBeenLastCalledWith(2, false)
    await expect(screen.queryByRole('option', { name: /Kitchen/ })).not.toBeInTheDocument()
  },
})
export const OnPhone = meta.story({ args: { value: [2] }, globals: onPhone })

/** A name that is not there yet becomes a tag with one press. */
export const CreateOne = meta.story({
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'Summer house')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    await userEvent.keyboard('{Enter}')
    await expect(args.onCreate).toHaveBeenCalledWith('Summer house')
  },
})

/** The same name in other letters is the same tag, so no second one is offered. */
export const HasThisName = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'CAR')
    await waitFor(() => expect(screen.getAllByRole('option')).toHaveLength(1))
    await expect(screen.queryByRole('option', { name: /Create/ })).not.toBeInTheDocument()
  },
})

/** Who looks for an archived one still finds it. */
export const InTheArchive = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await userEvent.type(await screen.findByRole('combobox', { name: 'Search, or write a new one' }), 'kit')
    await screen.findByRole('option', { name: /Kitchen renovation In the archive/ })
  },
})

/** Of several payments: one press gives the tag to the rest of them. */
export const OnSomeOfThem = meta.story({
  args: { value: [2], some: [3] },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Tags' }))
    await userEvent.click(await screen.findByRole('option', { name: /Mia Only some of them have it/ }))
    await expect(args.onToggle).toHaveBeenLastCalledWith(3, true)
  },
})

const first = meta.story({ args: { tags: [] } })
export const TheFirstOne = first
export const TheFirstOneOnPhone = first.extend({ globals: onPhone })
