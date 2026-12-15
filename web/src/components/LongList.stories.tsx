import { expect } from 'storybook/test'

import preview from '#.storybook/preview'
import { ListRow } from '@/components/ListRow'
import { LongList } from '@/components/LongList'

function Example({ count }: { count: number }) {
  return (
    <div className="max-w-md px-3">
      <LongList items={Array.from({ length: count }, (_, i) => i + 1)} step={3}>
        {(number) => (
          <li key={number}>
            <ListRow title={`Payment ${number}`} />
          </li>
        )}
      </LongList>
    </div>
  )
}

const meta = preview.meta({ title: 'Components/LongList', component: Example, args: { count: 5 } })

export const Default = meta.story()
export const Short = meta.story({ args: { count: 3 } })
export const More = meta.story({
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button', { name: 'Show 2 more' }))
    await expect(canvas.getByText('Payment 5')).toBeVisible()
    await expect(canvas.queryByRole('button')).not.toBeInTheDocument()
  },
})
