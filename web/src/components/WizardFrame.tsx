import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { LanguagePicker } from '@/components/LanguagePicker'
import { Panel } from '@/components/Panel'
import { reducedMotion } from '@/lib/motion'
import { useTint } from '@/lib/useTint'

type Props = {
  /** Names the page: when it changes, the new one slides in. */
  page: string
  /** Where the pages move: 1 is on, -1 is back. Left out for the very first page, which is just there. */
  way?: 1 | -1
  /** This page is sliding out; the next one follows. */
  leaving?: boolean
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

/**
 * One page of a wizard: the question on the light, the answer on glass. The line with the steps, the title and
 * the glass stand at the same place on every page, whatever their size; only what they say moves.
 */
export function WizardFrame(props: Props) {
  const { page, way, leaving = false, title, text, step, count, tint, languages = true, children } = props
  const { t } = useTranslation()
  const heading = useRef<HTMLHeadingElement>(null)
  const shown = useRef(page)
  const panel = useGrowingPanel(page)
  useTint(tint)

  // Takes keyboards and screen readers to the new question.
  useEffect(() => {
    if (shown.current === page) return
    shown.current = page
    heading.current?.focus({ preventScroll: true })
    window.scrollTo(0, 0)
  }, [page])

  const moves = leaving ? 'step-out' : way ? 'step-in' : ''
  const order = (n: number) => ({ '--way': way, '--order': n }) as CSSProperties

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
          <h1
            key={`${page}-title`}
            ref={heading}
            tabIndex={-1}
            style={order(0)}
            className={`${moves} text-4xl font-light tracking-tight text-balance outline-none md:text-5xl`}
          >
            {title}
          </h1>
          <p
            key={`${page}-text`}
            style={order(1)}
            className={`${moves} mt-4 max-w-md text-lg text-pretty text-muted-foreground`}
          >
            {text}
          </p>
        </div>
        <div ref={panel} className="min-w-0 self-start">
          <Panel className="overflow-clip">
            <div key={page} inert={leaving} style={order(2)} className={moves}>
              {children}
            </div>
          </Panel>
        </div>
      </div>
    </main>
  )
}

/** The glass stays where it is and grows or shrinks from the size of the last page to that of the new one. */
function useGrowingPanel(page: string) {
  const box = useRef<HTMLDivElement>(null)
  const height = useRef<number>(undefined)

  useLayoutEffect(() => {
    const glass = box.current?.firstElementChild as HTMLElement
    const next = glass.offsetHeight
    if (height.current && height.current !== next && !reducedMotion()) {
      const from = { height: `${height.current}px` }
      glass.animate([from, { height: `${next}px` }], {
        duration: 420,
        easing: 'cubic-bezier(0.16, 1, 0.3, 1)',
      })
    }
    // Follows every change, so that the next page starts from what was really there.
    const sizes = new ResizeObserver(() => (height.current = glass.offsetHeight))
    sizes.observe(glass)
    return () => sizes.disconnect()
  }, [page])

  return box
}
