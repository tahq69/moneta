import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Message } from '@/components/Message'
import { Button } from '@/components/ui/button'
import { formatDate, formatMoney } from '@/lib/format'
import { perYear, type Series } from '@/lib/recurring'

/** What people can answer: the new amount is right, or it was only once; it ended, or it goes on. */
export type SeriesAnswer = 'accept' | 'once' | 'ended' | 'goesOn'

type Props = {
  series: Series
  /** Where the page is about more than one. */
  named?: boolean
  onAnswer: (answer: SeriesAnswer) => Promise<unknown>
}

/** Something changed with a recurring payment: another price, or it does not come any more. */
export function SeriesNote({ series, named, onAnswer }: Props) {
  const { t, i18n } = useTranslation()
  const [pending, setPending] = useState(false)
  const { change, name, every, kind } = series
  if (!change) return null
  const money = (cents: number) => formatMoney(cents, i18n.language)
  const day = (date: string) => formatDate(date, i18n.language)

  async function answer(value: SeriesAnswer) {
    setPending(true)
    await onAnswer(value)
    setPending(false)
  }
  const button = (value: SeriesAnswer, first = false) => (
    <Button type="button" variant={first ? 'outline' : 'ghost'} disabled={pending} onClick={() => void answer(value)}>
      {t(`recurring.answers.${value}`)}
    </Button>
  )

  if (change.kind === 'stopped') {
    const date = day(change.last)
    const title = named ? `${name}: ${t('recurring.stopped', { date })}` : t('recurring.stoppedAlone', { date })
    return (
      <Message className="w-full" title={title}>
        <p>{t('recurring.stoppedHint')}</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {button('ended', true)}
          {button('goesOn')}
        </div>
      </Message>
    )
  }
  const { from, to, on } = change
  const year = Math.abs(perYear(to - from, every))
  // More money in is good news, and so is paying less.
  const worse = to > from === (kind !== 'in')
  const title = `${money(from)} → ${money(to)}`
  return (
    <Message className="w-full" tone={worse ? 'warning' : 'positive'} title={named ? `${name}: ${title}` : title}>
      <p>
        {t(to > from ? 'recurring.priceUp' : 'recurring.priceDown', { date: day(on), amount: money(year) })}
      </p>
      <div className="mt-2 flex flex-wrap gap-1">
        {button('accept', true)}
        {button('once')}
      </div>
    </Message>
  )
}
