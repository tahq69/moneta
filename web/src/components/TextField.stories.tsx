import { useState } from 'react'

import preview from '#.storybook/preview'
import { TextField } from '@/components/TextField'

const meta = preview.meta({
  title: 'Components/TextField',
  component: TextField,
  args: { label: 'Account name', value: '', onValueChange: () => {} },
  render: function Render(args) {
    const [value, setValue] = useState(args.value)
    return <TextField {...args} value={value} onValueChange={setValue} />
  },
  decorators: [
    (Story) => (
      <div className="max-w-sm">
        <Story />
      </div>
    ),
  ],
})

export const Empty = meta.story()
export const Filled = meta.story({ args: { value: 'Everyday account' } })
export const WithHint = meta.story({ args: { hint: 'Only your household sees this name.' } })
export const Password = meta.story({ args: { label: 'Password', type: 'password', value: 'a good password' } })
export const Disabled = meta.story({ args: { value: 'Everyday account', disabled: true } })
export const WithProblem = meta.story({
  args: { value: 'anna', hint: 'You will use it to log in.', error: 'Someone already uses this username.' },
})
