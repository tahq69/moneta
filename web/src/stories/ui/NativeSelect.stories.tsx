import preview from '#.storybook/preview'
import { NativeSelect, NativeSelectOptGroup, NativeSelectOption } from '@/components/ui/native-select'

const meta = preview.meta({
  title: 'UI/NativeSelect',
  component: NativeSelect,
  args: { 'aria-label': 'Account' },
  render: (args) => (
    <NativeSelect {...args}>
      <NativeSelectOption value="">All accounts</NativeSelectOption>
      <NativeSelectOptGroup label="Anna">
        <NativeSelectOption value="1">Everyday account</NativeSelectOption>
        <NativeSelectOption value="2">Savings</NativeSelectOption>
      </NativeSelectOptGroup>
      <NativeSelectOptGroup label="Shared">
        <NativeSelectOption value="3">Household card</NativeSelectOption>
      </NativeSelectOptGroup>
    </NativeSelect>
  ),
})

export const Default = meta.story()
export const Small = meta.story({ args: { size: 'sm' } })
export const Disabled = meta.story({ args: { disabled: true } })
