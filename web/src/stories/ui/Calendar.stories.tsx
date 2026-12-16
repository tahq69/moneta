import { useState } from 'react'
import { enGB, lv } from 'react-day-picker/locale'

import preview from '#.storybook/preview'
import { Calendar } from '@/components/ui/calendar'

const NOVEMBER = new Date(2026, 10, 18)

/** In forms it is inside a DateField. */
const meta = preview.meta({
  title: 'UI/Calendar',
  component: Calendar,
  parameters: { layout: 'centered' },
  args: { locale: enGB },
  render: function Render({ locale, disabled }) {
    const [day, setDay] = useState<Date | undefined>(NOVEMBER)
    return <Calendar mode="single" locale={locale} disabled={disabled} defaultMonth={NOVEMBER} selected={day} onSelect={setDay} />
  },
})

export const Default = meta.story({})
export const SomeDaysOff = meta.story({ args: { disabled: { after: new Date(2026, 10, 20) } } })
export const InLatvian = meta.story({ args: { locale: lv } })
