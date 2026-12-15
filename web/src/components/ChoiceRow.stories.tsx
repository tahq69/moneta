import { CompassIcon, FileDownIcon } from 'lucide-react'
import { fn } from 'storybook/test'

import preview from '#.storybook/preview'
import { ChoiceRow } from '@/components/ChoiceRow'

const meta = preview.meta({
  title: 'Components/ChoiceRow',
  component: ChoiceRow,
  decorators: [(Story) => <div className="max-w-lg px-3">{Story()}</div>],
  args: { icon: <FileDownIcon />, title: 'Import another file', hint: 'From another account.', onClick: fn() },
})

export const Default = meta.story()
export const WithoutHint = meta.story({ args: { icon: <CompassIcon />, title: 'Look around first', hint: undefined } })
