import preview from '#.storybook/preview'
import { Message } from '@/components/Message'

const meta = preview.meta({
  title: 'Components/Message',
  component: Message,
  args: { title: 'The first statement of this account', children: 'The account will start with €310.00.' },
})

export const Plain = meta.story()
export const Positive = meta.story({ args: { tone: 'positive', title: 'The balance matches your bank', children: 'Both say €310.00.' } })
export const Warning = meta.story({ args: { tone: 'warning', title: '2 lines cannot be read', children: 'Moneta will leave this out.' } })
export const OnlyATitle = meta.story({ args: { children: undefined } })
