import preview from '#.storybook/preview'
import { BalanceCheck } from '@/components/BalanceCheck'

const meta = preview.meta({
  title: 'Components/BalanceCheck',
  component: BalanceCheck,
  args: { statement: 1240_55, moneta: 1240_55 },
})

export const Matches = meta.story()
export const Differs = meta.story({ args: { moneta: 1285_55 } })
