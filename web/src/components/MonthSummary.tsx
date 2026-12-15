import { cn } from 'cn'
import { ChevronDownIcon } from 'lucide-react'
import { type ComponentProps, type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { CategoryView } from '@/lib/categories'
import { formatMoney } from '@/lib/format'
import { foldParts, type MonthSummary as Summary, type Part, ringOf } from '@/lib/transactions'

const ROOM = 6 // parts with a place of their own; the list still fits beside the ring on a laptop
const GAP = 0.6 // of a ring of 100

type Props = {
  /** "2026-11", or "all". Another one turns the ring: forward for a later month, back for an earlier one. */
  month: string
  summary: Summary
  categories: Map<number, CategoryView>
  chosen?: number | 'none'
  /** Pressing the chosen one again gives undefined. */
  onChoose: (category?: number | 'none') => void
}

/** A category, what has none yet, or everything too small for the ring. */
type Id = number | 'none' | 'rest'

const idOf = (part: Part) => part.category ?? 'none'

/**
 * Where the money of a month went. The ring is what came in, its open end is what is left. The list under
 * it says the same in words, and choosing a part of it is choosing a category for the page.
 */
export function MonthSummary({ month, summary, categories, chosen, onChoose }: Props) {
  const { t, i18n } = useTranslation()
  const [pointed, setPointed] = useState<Id>()
  const leaving = useRef<number>(undefined)
  // Between two parts is a gap: without this pause the whole month would flash up on the way to the next one.
  function point(id?: Id) {
    clearTimeout(leaving.current)
    if (id !== undefined) setPointed(id)
    else leaving.current = window.setTimeout(() => setPointed(undefined), 150)
  }
  const [unfolded, setUnfolded] = useState(false)
  const list = useRef<HTMLUListElement>(null)
  useEffect(() => showChosen(list.current), [chosen, month])
  const [{ turns, last, back }, setTurn] = useState({ turns: 0, last: month, back: false })
  if (last !== month) setTurn({ turns: turns + (month < last ? -1 : 1), last: month, back: month < last })
  const money = (cents: number) => formatMoney(cents, i18n.language)

  const all = summary.parts.flatMap((part) => [part, ...(part.inside ?? [])])
  // Income, or nothing without a category: then the ring keeps showing the whole month.
  const selected = all.some((part) => idOf(part) === chosen) ? chosen : undefined

  const { shown, rest } = foldParts(summary.parts, ROOM)
  const restAmount = rest.reduce((sum, part) => sum + part.amount, 0)
  const parent = typeof selected === 'number' ? (categories.get(selected)?.parent ?? selected) : selected
  const inRest = rest.some((part) => idOf(part) === parent)
  const open = unfolded || inRest
  const listed = open ? [...shown, ...rest] : shown

  const colorOf = (id: Id) =>
    typeof id === 'number' ? categories.get(id)?.color : `var(--series-${id})`
  const nameOf = (id: Id) =>
    typeof id === 'number' ? categories.get(id)?.name : t(id === 'none' ? 'transactions.noCategory' : 'summary.rest')

  const arcs: { id: Id; amount: number }[] = shown.map((p) => ({ id: idOf(p), amount: p.amount }))
  if (rest.length) arcs.push({ id: 'rest', amount: restAmount })
  const places = ringOf(
    arcs.map((a) => a.amount),
    summary.income,
  )
  const used = places.reduce((sum, p) => sum + p.size, 0)
  // Every part that any month can have: so each one can grow, shrink and move from month to month.
  const tops = [...categories.values()].filter((c) => c.kind === 'spending' && c.parent === undefined)
  const drawn: Id[] = [...tops.map((c) => c.id), 'none', 'rest']
  const lit = pointed ?? (inRest ? 'rest' : parent)

  const amountOf = (id: Id) =>
    id === 'rest' ? restAmount : (all.find((p) => idOf(p) === id)?.amount ?? 0)
  const about = pointed ?? selected
  const left = summary.income - summary.spent
  const amount = useCounted(about ? amountOf(about) : summary.spent, month)

  // Whoever is in front, in the direction of the turn, starts first: so they do not run into each other.
  const waitOf = (i: number) => (back ? i : arcs.length - i) * 20
  // With another month the lines come one after another, from the side the month is on.
  const enter = (i: number) => (turns === 0 ? undefined : { back, wait: i * 35 })

  return (
    <section aria-label={t('summary.title')} className="flex w-full min-w-0 flex-col gap-4 lg:gap-6">
      <div className="flex items-center gap-5 lg:relative lg:w-72 lg:self-center">
        <svg viewBox="0 0 400 400" aria-hidden className="w-32 shrink-0 -rotate-90 overflow-visible lg:w-full">
          <Arc
            at={used}
            size={used ? 100 - used - GAP : 100}
            turns={turns}
            wait={waitOf(arcs.length)}
            className="stroke-card dark:stroke-secondary"
          />
          {drawn.map((id) => {
            const i = arcs.findIndex((arc) => arc.id === id)
            const there = i >= 0
            return (
              <Arc
                key={id}
                // What is not in this month waits, without a size, where the spending ends.
                at={there ? places[i].at : used}
                size={there ? Math.max(0.4, places[i].size - GAP) : 0}
                turns={turns}
                wait={waitOf(there ? i : arcs.length)}
                stroke={colorOf(id)}
                onPointerEnter={() => point(id)}
                onPointerLeave={() => point()}
                onClick={() => (id === 'rest' ? setUnfolded(!open) : onChoose(chosen === id ? undefined : id))}
                className={cn(
                  there ? 'cursor-pointer [pointer-events:stroke]' : 'pointer-events-none',
                  lit === id && '[stroke-width:52]',
                  lit !== undefined && lit !== id && 'opacity-40',
                )}
              />
            )
          })}
        </svg>
        {/* The amount stays in the middle, whatever is above and under it. */}
        <div className="grid min-w-0 flex-1 grid-rows-[1fr_auto_1fr] self-stretch lg:pointer-events-none lg:absolute lg:inset-[17%] lg:text-center">
          <FadingText text={(about ? nameOf(about) : undefined) ?? t('summary.spent')} className="line-clamp-2" end />
          <p className="text-3xl font-medium tracking-tight tabular-nums">{money(amount)}</p>
          <FadingText
            text={
              about
                ? t('summary.share', { percent: Math.round((amountOf(about) / Math.max(1, summary.spent)) * 100) })
                : summary.income === 0
                  ? t('summary.nothingIn')
                  : left < 0
                    ? t('summary.over', { amount: money(-left) })
                    : t('summary.left', { left: money(left), income: money(summary.income) })
            }
            className={cn('text-sm tabular-nums', !about && left < 0 ? 'text-negative' : 'text-muted-foreground')}
          />
        </div>
      </div>
      {/* On phones one line that can be pushed aside, to the edges of the screen. */}
      <ul
        key={month}
        ref={list}
        className="relative flex gap-1 max-lg:-mx-5 max-lg:[scrollbar-width:none] max-lg:overflow-x-auto max-lg:px-4 max-lg:py-1 lg:max-h-[max(18rem,calc(100svh-30rem))] lg:flex-col lg:gap-0 lg:overflow-x-hidden lg:overflow-y-auto lg:p-1 max-lg:[&::-webkit-scrollbar]:hidden"
      >
        {listed.map((part, i) => {
          const id = idOf(part)
          const line = (p: Part, inside?: boolean) => (
            <PartLine
              key={idOf(p)}
              name={nameOf(idOf(p)) ?? ''}
              amount={money(p.amount)}
              color={colorOf(idOf(p))}
              inside={inside}
              enter={enter(i)}
              pressed={chosen === idOf(p)}
              onClick={() => onChoose(chosen === idOf(p) ? (inside ? id : undefined) : idOf(p))}
            />
          )
          return [line(part), ...(parent === id ? (part.inside ?? []).map((p) => line(p, true)) : [])]
        })}
        {rest.length > 0 && !inRest && (
          <PartLine
            name={unfolded ? t('summary.fold') : t('summary.rest')}
            amount={unfolded ? undefined : money(restAmount)}
            color={colorOf('rest')}
            enter={enter(listed.length)}
            expanded={unfolded}
            onClick={() => setUnfolded(!unfolded)}
          />
        )}
      </ul>
    </section>
  )
}

/** Moves the list, and not the page, until the chosen line can be seen. */
function showChosen(list: HTMLElement | null) {
  const line = list?.querySelector('[aria-pressed=true]')?.parentElement
  if (!list || !line) return
  const off = (start: number, size: number, from: number, room: number) =>
    start < from ? start - from : Math.max(0, start + size - from - room)
  list.scrollBy(
    off(line.offsetLeft, line.offsetWidth, list.scrollLeft, list.clientWidth),
    off(line.offsetTop, line.offsetHeight, list.scrollTop, list.clientHeight),
  )
}

type ArcProps = ComponentProps<'circle'> & {
  /** Where it starts and how long it is, on a ring of 100. */
  at: number
  size: number
  /** Whole turns since the page was opened. One more, and it goes around once on the way to its place. */
  turns: number
  /** Milliseconds before it starts to move. */
  wait: number
}

function Arc({ at, size, turns, wait, className, ...circle }: ArcProps) {
  return (
    <circle
      cx="200"
      cy="200"
      r="170"
      pathLength="100"
      fill="none"
      strokeDasharray={`${Math.max(0, size)} 100`}
      className={cn(
        'origin-center [stroke-width:36] [transition:stroke-width_300ms_ease-out,opacity_300ms_ease-out,rotate_900ms_cubic-bezier(0.3,0.8,0.2,1)_var(--wait),stroke-dasharray_900ms_cubic-bezier(0.3,0.8,0.2,1)_var(--wait)] motion-reduce:transition-none',
        className,
      )}
      style={{ rotate: `${(at / 100 + turns) * 360}deg`, '--wait': `${wait}ms` } as CSSProperties}
      {...circle}
    />
  )
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

const TURN = 900 // ms, as long as the ring turns
const FADE = 250 // ms

/** The amount runs to its new value from what is shown now: slowly with another month, else quickly. */
function useCounted(amount: number, month: string) {
  const [counted, setCounted] = useState<number>()
  const shown = useRef(amount)
  const before = useRef(month)
  useLayoutEffect(() => {
    const from = shown.current
    const time = before.current === month ? FADE : TURN
    before.current = month
    const show = (value: number) => {
      shown.current = value
      setCounted(value === amount ? undefined : value)
    }
    if (from === amount || reducedMotion()) return show(amount)
    show(from)
    const start = performance.now()
    let frame = requestAnimationFrame(function step(now) {
      const left = (1 - Math.min(1, Math.max(0, now - start) / time)) ** 3
      show(Math.round(amount + (from - amount) * left))
      if (left) frame = requestAnimationFrame(step)
    })
    return () => cancelAnimationFrame(frame)
  }, [amount, month])
  return counted ?? amount
}

type FadingTextProps = {
  text: string
  className: string
  /** It stands on the lower edge of its place, and not under the upper one. */
  end?: boolean
}

/** A text that changes softly: the old one fades out while the new one fades in at the same place. */
function FadingText({ text, className, end }: FadingTextProps) {
  const [layers, setLayers] = useState([{ id: 0, text, className }])
  const top = layers.at(-1)!
  if (top.text !== text) {
    // Two old ones at most: people move over the ring faster than texts fade.
    setLayers([...(reducedMotion() ? [] : layers.slice(-2)), { id: top.id + 1, text, className }])
  }
  useEffect(() => {
    if (layers.length === 1) return
    const timer = setTimeout(() => setLayers((all) => all.slice(-1)), FADE)
    return () => clearTimeout(timer)
  }, [layers])

  return (
    <div className="relative">
      {layers.map((layer) => (
        <p
          key={layer.id}
          aria-hidden={layer !== top || undefined}
          // The old one is mostly gone when the new one comes: two texts on each other cannot be read.
          style={layer === top ? { transitionDuration: `${FADE}ms`, transitionDelay: '60ms' } : { transitionDuration: '120ms' }}
          className={cn(
            'absolute inset-x-0 text-balance wrap-break-word transition-opacity ease-out motion-reduce:transition-none',
            end ? 'bottom-0' : 'top-0',
            layer === top ? ['opacity-100', layer.id > 0 && 'starting:opacity-0'] : 'opacity-0',
            layer === top ? className : layer.className,
          )}
        >
          {layer.text}
        </p>
      ))}
    </div>
  )
}

type PartLineProps = {
  name: string
  amount?: string
  color?: string
  /** A part of the one above it. */
  inside?: boolean
  /** How it comes in with another month: from which side, and after how many ms. */
  enter?: { back: boolean; wait: number }
  pressed?: boolean
  /** Opens the parts that are too small for the ring. */
  expanded?: boolean
  onClick: () => void
}

function PartLine({ name, amount, color, inside, enter, pressed, expanded, onClick }: PartLineProps) {
  return (
    <li
      className={cn(
        'max-lg:shrink-0',
        enter && 'animate-in duration-500 ease-out fill-mode-both fade-in-0 motion-reduce:animate-none',
        enter && (enter.back ? 'slide-in-from-left-6' : 'slide-in-from-right-6'),
      )}
      style={enter && { animationDelay: `${enter.wait}ms` }}
    >
      <button
        type="button"
        aria-pressed={pressed}
        aria-expanded={expanded}
        onClick={onClick}
        className={cn(
          'flex min-h-10 w-full items-center gap-2.5 rounded-full px-3.5 text-left outline-none transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground max-lg:bg-secondary lg:min-h-9',
          inside && 'lg:pl-9',
        )}
      >
        <span
          aria-hidden
          className={cn('shrink-0 rounded-full', inside ? 'size-1.5' : 'size-2.5')}
          style={{ background: color }}
        />
        <span className="min-w-0 lg:flex-1 lg:wrap-break-word">{name}</span>
        {amount && <span className="tabular-nums">{amount}</span>}
        {expanded !== undefined && (
          <ChevronDownIcon aria-hidden className={cn('size-4 shrink-0 transition-transform', expanded && 'rotate-180')} />
        )}
      </button>
    </li>
  )
}
