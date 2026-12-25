import { cn } from 'cn'
import { ChevronDownIcon } from 'lucide-react'
import { type ComponentProps, type CSSProperties, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { FadingText } from '@/components/FadingText'
import type { CategoryView } from '@/lib/categories'
import { formatMoney } from '@/lib/format'
import { foldParts, type Part, ringOf } from '@/lib/transactions'
import { useCounted } from '@/lib/useCounted'
import { useTurn } from '@/lib/useTurn'

const ROOM = 6 // parts with a place of their own; the list still fits beside the ring on a laptop
const GAP = 0.6 // of a ring of 100

/** What the ring says in its middle. */
export type RingWords = {
  /** The whole ring, in cents. */
  whole: number
  title: string
  amount: number
  note: string
  /** The note is about money that is missing. */
  bad?: boolean
  /** How much a part is of all of them, such as "27% of what was spent". */
  share: (percent: number) => string
}

type Props = {
  /** What the ring is about, for screen readers. */
  label: string
  /** "2026-11", "2026", or "all". Another one turns the ring: forward for a later time, back for an earlier one. */
  period: string
  /** The largest first. Amounts are positive. */
  parts: Part[]
  words: RingWords
  categories: Map<number, CategoryView>
  chosen?: RingPart
  /** Pressing the chosen one again gives undefined. */
  onChoose: (part?: RingPart) => void
}

/** A category, what pays back debts or goes to savings, or what has no category yet. */
export type RingPart = number | 'debts' | 'savings' | 'none'
/** The same, or everything too small for the ring. */
type Id = RingPart | 'rest'

const NAMES = { debts: 'nav.debts', savings: 'nav.savings', none: 'transactions.noCategory', rest: 'summary.rest' } as const

const idOf = (part: Part) => part.category ?? 'none'

/**
 * Money and the parts it has. The open end of the ring is what is left. The list under it says the same in
 * words, and a part is chosen in both.
 */
export function MoneyRing({ label, period, parts, words, categories, chosen, onChoose }: Props) {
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
  useEffect(() => showChosen(list.current), [chosen, period])
  const { turns, back } = useTurn(period)
  const money = (cents: number) => formatMoney(cents, i18n.language)

  const all = parts.flatMap((part) => [part, ...(part.inside ?? [])])
  // Income, or nothing without a category: then the ring keeps showing the whole month.
  const selected = all.some((part) => idOf(part) === chosen) ? chosen : undefined

  const { shown, rest } = foldParts(parts, ROOM)
  const restAmount = rest.reduce((sum, part) => sum + part.amount, 0)
  const parent = typeof selected === 'number' ? (categories.get(selected)?.parent ?? selected) : selected
  const inRest = rest.some((part) => idOf(part) === parent)
  const open = unfolded || inRest
  const listed = open ? [...shown, ...rest] : shown

  const colorOf = (id: Id) =>
    typeof id === 'number' ? categories.get(id)?.color : `var(--series-${id})`
  const nameOf = (id: Id) =>
    typeof id === 'number' ? categories.get(id)?.name : t(NAMES[id])

  const arcs: { id: Id; amount: number }[] = shown.map((p) => ({ id: idOf(p), amount: p.amount }))
  if (rest.length) arcs.push({ id: 'rest', amount: restAmount })
  const places = ringOf(
    arcs.map((a) => a.amount),
    words.whole,
  )
  const used = places.reduce((sum, p) => sum + p.size, 0)
  // Every part that any time can have: so each one can grow, shrink and move from one to another.
  const tops = [...categories.values()].filter((c) => c.kind === 'spending' && c.parent === undefined)
  const drawn: Id[] = [...tops.map((c) => c.id), 'debts', 'savings', 'none', 'rest']
  const lit = pointed ?? (inRest ? 'rest' : parent)

  const amountOf = (id: Id) =>
    id === 'rest' ? restAmount : (all.find((p) => idOf(p) === id)?.amount ?? 0)
  const about = pointed ?? selected
  const sum = parts.reduce((total, part) => total + part.amount, 0)
  const amount = useCounted(about ? amountOf(about) : words.amount, period)

  // Whoever is in front, in the direction of the turn, starts first: so they do not run into each other.
  const waitOf = (i: number) => (back ? i : arcs.length - i) * 20
  // With another time the lines come one after another, from the side it is on.
  const enter = (i: number) => (turns === 0 ? undefined : { back, wait: i * 35 })

  return (
    <section aria-label={label} className="flex w-full min-w-0 flex-col gap-4 lg:gap-6">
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
                // What is not there now waits, without a size, where the spending ends.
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
          <FadingText text={(about ? nameOf(about) : undefined) ?? words.title} className="line-clamp-2" end />
          <p className="text-3xl font-medium tracking-tight tabular-nums">{money(amount)}</p>
          <FadingText
            text={about ? words.share(Math.round((amountOf(about) / Math.max(1, sum)) * 100)) : words.note}
            className={cn('text-sm tabular-nums', !about && words.bad ? 'text-negative' : 'text-muted-foreground')}
          />
        </div>
      </div>
      {/* On phones one line that can be pushed aside, to the edges of the screen. */}
      <ul
        key={period}
        ref={list}
        className="relative flex gap-1 max-lg:-mr-4 max-lg:-ml-5 max-lg:[scrollbar-width:none] max-lg:overflow-x-auto max-lg:px-4 max-lg:py-1 lg:max-h-[max(18rem,calc(100svh-30rem))] lg:flex-col lg:gap-0 lg:overflow-x-hidden lg:overflow-y-auto lg:p-1 max-lg:[&::-webkit-scrollbar]:hidden"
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

type PartLineProps = {
  name: string
  amount?: string
  color?: string
  /** A part of the one above it. */
  inside?: boolean
  /** How it comes in with another time: from which side, and after how many ms. */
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
          className={cn('shrink-0 rounded-full', inside ? 'size-1.5' : 'size-2.5', pressed && 'ring-1 ring-primary-foreground')}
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
