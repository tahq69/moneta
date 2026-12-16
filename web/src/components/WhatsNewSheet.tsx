import { ArrowRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { FormSheet } from '@/components/FormSheet'
import { Button } from '@/components/ui/button'
import type { Release } from '@/lib/computer'
import { formatDate } from '@/lib/format'

type Props = {
  open: boolean
  onClose: () => void
  /** The newest first. After an update: only those that this person has not seen. */
  releases: Release[]
  /** It opened by itself after an update. */
  updated?: boolean
  onOpen: (page: string) => void
}

/** What each version brought, in plain words, with a way to the page where people can see it. */
export function WhatsNewSheet({ open, onClose, releases, updated, onOpen }: Props) {
  const { t, i18n } = useTranslation()
  return (
    <FormSheet
      open={open}
      onClose={onClose}
      title={updated && releases[0] ? t('news.updated', { version: releases[0].version }) : t('news.title')}
    >
      <div className="flex min-h-0 flex-1 flex-col gap-9 overflow-y-auto px-5 pt-1 pb-8 md:px-7">
        {releases.map(({ version, date, notes }) => (
          <section key={version}>
            {/* One version alone is in the title already. */}
            {!(updated && releases.length === 1) && <h3 className="font-medium">{t('app.version', { version })}</h3>}
            <p className="text-sm text-muted-foreground">{formatDate(date, i18n.language)}</p>
            <ul className="mt-4 flex flex-col gap-4">
              {notes.map(({ text, to }) => (
                <li key={text} className="flex gap-3">
                  <span aria-hidden className="mt-2.5 size-1.5 shrink-0 rounded-full bg-foreground" />
                  <div className="min-w-0 flex-1 text-pretty">
                    {text}
                    {to && (
                      <Button
                        type="button"
                        variant="ghost"
                        className="-ml-4 flex"
                        aria-label={`${t('news.show')}: ${text}`}
                        onClick={() => {
                          onClose()
                          onOpen(to)
                        }}
                      >
                        {t('news.show')}
                        <ArrowRightIcon aria-hidden />
                      </Button>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {updated && (
        <div className="border-t px-5 py-4 md:px-7">
          <Button type="button" className="w-full md:w-auto" onClick={onClose}>
            {t('news.seen')}
          </Button>
        </div>
      )}
    </FormSheet>
  )
}
