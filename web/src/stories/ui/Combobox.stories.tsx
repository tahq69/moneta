import { screen } from 'storybook/test'

import preview from '#.storybook/preview'
import { Button } from '@/components/ui/button'
import {
  Combobox,
  ComboboxCollection,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxGroup,
  ComboboxInput,
  ComboboxItem,
  ComboboxLabel,
  ComboboxList,
  ComboboxTrigger,
  ComboboxValue,
} from '@/components/ui/combobox'
import { InputGroupAddon } from '@/components/ui/input-group'

const accounts = ['Everyday account', 'Household card', 'Savings', 'Holiday pot']
const months = Array.from({ length: 24 }, (_, i) => `${String((i % 12) + 1).padStart(2, '0')}.${2026 - Math.floor(i / 12)}`)
const groups = [
  { value: 'Anna', items: ['Everyday account', 'Savings'] },
  { value: 'Shared', items: ['Household card', 'Holiday pot'] },
]

/** Replaces the arrow of ComboboxInput, which has no name for screen readers. */
const arrow = (
  <InputGroupAddon align="inline-end">
    <ComboboxTrigger aria-label="Open the list" />
  </InputGroupAddon>
)

const list = (
  <ComboboxList>
    {(item: string) => (
      <ComboboxItem key={item} value={item}>
        {item}
      </ComboboxItem>
    )}
  </ComboboxList>
)

const meta = preview.meta({
  title: 'UI/Combobox',
  component: Combobox,
  parameters: { docs: { story: { inline: false, height: '360px' } } },
})

export const Closed = meta.story({
  render: () => (
    <Combobox items={accounts} defaultValue="Savings">
      <ComboboxInput aria-label="Account" className="w-64" showTrigger={false}>
        {arrow}
      </ComboboxInput>
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  ),
})

export const Disabled = meta.story({
  render: () => (
    <Combobox items={accounts} defaultValue="Savings" disabled>
      <ComboboxInput aria-label="Account" className="w-64" disabled showTrigger={false}>
        {arrow}
      </ComboboxInput>
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  ),
})

/** More than fits: the list scrolls. */
export const LongList = meta.story({
  render: () => (
    <Combobox items={months}>
      <ComboboxInput aria-label="Month" placeholder="Choose a month" className="w-64" showTrigger={false}>
        {arrow}
      </ComboboxInput>
      <ComboboxContent>{list}</ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('combobox'))
    await screen.findByRole('listbox')
  },
})

export const NothingFound = meta.story({
  render: () => (
    <Combobox items={accounts}>
      <ComboboxInput aria-label="Account" className="w-64" showTrigger={false}>
        {arrow}
      </ComboboxInput>
      <ComboboxContent>
        <ComboboxEmpty>No such account</ComboboxEmpty>
        {list}
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole('combobox'), 'xyz')
    await screen.findByText('No such account')
  },
})

/** A button that opens the list: the keyboard of a phone stays closed until someone searches. */
export const FromAButton = meta.story({
  render: () => (
    <Combobox items={groups} defaultValue="Household card">
      <ComboboxTrigger render={<Button variant="outline" className="w-64 justify-between" />} aria-label="Account">
        <ComboboxValue />
      </ComboboxTrigger>
      <ComboboxContent aria-label="Account">
        <ComboboxInput aria-label="Search" placeholder="Search" showTrigger={false} />
        <ComboboxList>
          {(group: (typeof groups)[number]) => (
            <ComboboxGroup key={group.value} items={group.items}>
              <ComboboxLabel>{group.value}</ComboboxLabel>
              <ComboboxCollection>
                {(item: string) => (
                  <ComboboxItem key={item} value={item}>
                    {item}
                  </ComboboxItem>
                )}
              </ComboboxCollection>
            </ComboboxGroup>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  ),
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByLabelText('Account'))
    await screen.findByRole('listbox')
  },
})
