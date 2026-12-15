import preview from '#.storybook/preview'
import { Spinner } from '@/components/ui/spinner'

const meta = preview.meta({ title: 'UI/Spinner', component: Spinner })

export const Default = meta.story()
export const Large = meta.story({ args: { className: 'size-8' } })
