import { SearchIcon } from 'lucide-react'

import preview from '#.storybook/preview'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'

const meta = preview.meta({
  title: 'UI/InputGroup',
  component: InputGroup,
  render: () => (
    <InputGroup className="w-64">
      <InputGroupAddon>
        <SearchIcon aria-hidden />
      </InputGroupAddon>
      <InputGroupInput aria-label="Search" placeholder="Search" />
    </InputGroup>
  ),
})

export const Default = meta.story()
