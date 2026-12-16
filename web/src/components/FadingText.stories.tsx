import { useState } from 'react'

import preview from '#.storybook/preview'
import { FadingText } from '@/components/FadingText'
import { Button } from '@/components/ui/button'

const meta = preview.meta({ title: 'Components/FadingText', component: FadingText })

const TEXTS = ['Spent in all', 'Groceries', 'Phone and subscriptions']

/** Press the button: the words change softly, and nothing around them moves. */
export const Default = meta.story({
  render: function Render() {
    const [at, setAt] = useState(0)
    return (
      <div className="flex flex-col items-start gap-4">
        <div className="h-7 w-64">
          <FadingText text={TEXTS[at % TEXTS.length]} className="text-lg" />
        </div>
        <Button variant="secondary" onClick={() => setAt(at + 1)}>
          Next one
        </Button>
      </div>
    )
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole('button'))
    await canvas.findByText('Groceries')
  },
})
