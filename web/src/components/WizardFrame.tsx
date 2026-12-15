import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { GrowingPanel } from '@/components/GrowingPanel'
import { LanguagePicker } from '@/components/LanguagePicker'
import { Slide } from '@/components/Slide'
import { StepTitle } from '@/components/StepTitle'
import type { Move } from '@/lib/usePages'
import { useTint } from '@/lib/useTint'

type Props = {
  /** Names the page: when it changes, the new one slides in. */
  page: string
  move?: Move
  title: string
  text: string
  /** Which step this is, from 1. After the last one: all steps are done. */
  step: number
  count: number
  /** The colour of the light: each step has its own. */
  tint?: string
  /** The small language buttons; the step that asks for the language has big ones. */
  languages?: boolean
  children: ReactNode
}

const still: Move = { leaving: false }

/**
 * One page of a wizard: the question on the light, the answer on glass. The line with the steps, the title and
 * the glass stand at the same place on every page, whatever their size; only what they say moves.
 */
export function WizardFrame({ page, move = still, title, text, step, count, tint, languages = true, children }: Props) {
  const { t } = useTranslation()
  useTint(tint)

  return (
    // The margin counts with the whole window, so a scrollbar on a long page does not push the others aside.
    <main className="ml-[max(0px,calc((100vw-72rem)/2))] flex min-h-svh max-w-6xl flex-col gap-8 px-4 max-[72rem]:overflow-x-clip py-5 md:px-8 md:py-8">
      <div className="flex h-12 items-center justify-between gap-4">
        <img src="/favicon.svg" alt={t('app.name')} className="size-10" />
        {languages && <LanguagePicker />}
      </div>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-16 lg:pt-[clamp(0px,calc((100svh-50rem)/3),8rem)]">
        <div className="px-1 lg:pt-8">
          {/* The dots come first: their width never changes, so the words do not move either. */}
          <div className="mb-5 flex h-6 items-center gap-4">
            <div aria-hidden className="flex gap-1.5">
              {Array.from({ length: count }, (_, i) => (
                <span
                  key={i}
                  className={`h-1.5 rounded-full transition-[width,background-color] duration-500 motion-reduce:transition-none ${i + 1 === step ? 'w-6' : 'w-1.5'} ${i < step ? 'bg-foreground' : 'bg-foreground/25'}`}
                />
              ))}
            </div>
            {step <= count && <p className="text-muted-foreground">{t('wizard.step', { step, count })}</p>}
          </div>
          <StepTitle as="h1" page={page} move={move} title={title} text={text} />
        </div>
        <GrowingPanel page={page}>
          <Slide key={page} move={move} order={2}>
            {children}
          </Slide>
        </GrowingPanel>
      </div>
    </main>
  )
}
