import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import { restrictToParentElement, restrictToVerticalAxis } from '@dnd-kit/modifiers'
import { SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { cn } from 'cn'
import { GripVerticalIcon } from 'lucide-react'
import { type ReactNode, useRef } from 'react'
import { useTranslation } from 'react-i18next'

import { reducedMotion } from '@/lib/motion'

// Lines differ in height, the more so with a list inside, so their centres say little: a tall one would stay closest
// to its own place. The pointer counts, or with the keyboard the edge that goes ahead: the top going up, the bottom
// going down, which is where dnd-kit puts the line it moves.
const nearestLine: CollisionDetection = ({ active, collisionRect, droppableContainers, droppableRects, pointerCoordinates }) => {
  const edge = collisionRect.top < (active.rect.current.initial?.top ?? collisionRect.top) ? 'top' : 'bottom'
  return droppableContainers
    .flatMap((droppableContainer) => {
      const { id } = droppableContainer
      const rect = droppableRects.get(id)
      if (!rect) return []
      const value = pointerCoordinates
        ? Math.max(rect.top - pointerCoordinates.y, pointerCoordinates.y - rect.bottom, 0)
        : Math.abs(collisionRect[edge] - rect[edge])
      return [{ id, data: { droppableContainer, value } }]
    })
    .toSorted((a, b) => a.data.value - b.data.value)
}

type Props<Item> = {
  items: Item[]
  nameOf: (item: Item) => string
  /** The item goes to the place of another one. */
  onMove: (from: number, to: number) => void
  /** Without handles: the order cannot be changed now, such as when only some items are shown. */
  fixed?: boolean
  children: (item: Item, place: number) => ReactNode
  /** What goes along with a line, under it, such as a list of its own. */
  inside?: (item: Item) => ReactNode
}

/** A list whose order people change with the handle of a line: with a mouse, a finger, or the arrow keys. */
export function SortableList<Item extends { id: number }>({ items, nameOf, onMove, fixed, children, inside }: Props<Item>) {
  const { t } = useTranslation()
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      scrollBehavior: reducedMotion() ? 'auto' : 'smooth',
    }),
  )
  const placeOf = (id?: UniqueIdentifier) => items.findIndex((item) => item.id === id)
  const say = (key: string, id: UniqueIdentifier, over: UniqueIdentifier = id) =>
    t(`sort.${key}`, { name: nameOf(items[placeOf(id)]), place: placeOf(over) + 1, total: items.length })
  // Right after the start it is "over" its own place, which would cut off what was just said.
  const started = useRef(false)
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      started.current = true
      return say('taken', active.id)
    },
    onDragOver: ({ active, over }) => {
      const still = started.current && over?.id === active.id
      started.current = false
      return still ? undefined : say('moved', active.id, over?.id)
    },
    onDragEnd: ({ active, over }) => say('dropped', active.id, over?.id),
    onDragCancel: ({ active }) => say('cancelled', active.id),
  }

  function end({ active, over }: DragEndEvent) {
    if (over && active.id !== over.id) onMove(placeOf(active.id), placeOf(over.id))
  }

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={nearestLine}
      modifiers={[restrictToVerticalAxis, restrictToParentElement]}
      accessibility={{ announcements, screenReaderInstructions: { draggable: t('sort.how') } }}
      onDragEnd={end}
    >
      <SortableContext items={items} strategy={verticalListSortingStrategy} disabled={fixed}>
        <ul>
          {items.map((item, i) => (
            <Line key={item.id} id={item.id} name={nameOf(item)} fixed={fixed} inside={inside?.(item)}>
              {children(item, i)}
            </Line>
          ))}
        </ul>
      </SortableContext>
    </DndContext>
  )
}

type LineProps = { id: number; name: string; fixed?: boolean; inside?: ReactNode; children: ReactNode }

function Line({ id, name, fixed, inside, children }: LineProps) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({ id })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition: reducedMotion() ? undefined : transition }}
      className={cn('rounded-2xl', isDragging && 'relative z-10 bg-popover shadow-lg')}
    >
      <div className="flex items-center gap-1">
        {!fixed && (
          <button
            ref={setActivatorNodeRef}
            type="button"
            aria-label={t('sort.handle', { name })}
            aria-describedby={attributes['aria-describedby']}
            {...listeners}
            // touch-none: a finger on the handle moves the line and not the page.
            className="-ml-3 grid h-11 w-9 shrink-0 cursor-grab touch-none place-items-center rounded-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring active:cursor-grabbing"
          >
            <GripVerticalIcon aria-hidden className="size-5" />
          </button>
        )}
        <div className="min-w-0 flex-1">{children}</div>
      </div>
      {inside}
    </li>
  )
}
