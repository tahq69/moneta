import { useState } from 'react'
import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { RadioList } from '@/components/RadioList'

const options = [
  { value: 1, title: 'Laura', detail: '28 Nov 2026 · For the holidays', end: '€150.00' },
  { value: 2, title: 'Mountain Outdoor International Equipment Store', detail: '29 Nov 2026 · Order 5512-A', end: '€150.00' },
  { value: 3, title: 'Another one' },
]

const meta = preview.meta({ title: 'Components/RadioList', component: RadioList })

type Args = { hint?: string; error?: string }

function Example(props: Args) {
  const [value, setValue] = useState<number>()
  return (
    <div className="max-w-sm">
      <RadioList label="Which one is it?" options={options} value={value} onValueChange={setValue} {...props} />
    </div>
  )
}

export const Default = meta.story({
  render: () => <Example hint="The same amount, at most four days apart." />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByText('Another one'))
    await expect(canvas.getByRole('radio', { name: 'Another one' })).toBeChecked()
    await userEvent.keyboard('{ArrowUp}')
    await expect(canvas.getByRole('radio', { name: /^Mountain Outdoor/ })).toBeChecked()
  },
})

export const NothingChosen = meta.story({ render: () => <Example error="Choose one of them." /> })
