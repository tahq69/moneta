import { useState } from 'react'

import { reducedMotion } from '@/lib/motion'

const LEAVE = 140 // ms that a page takes to slide out, as long as .step-out in index.css

/** How a page moves: 1 is on, -1 is back. Without `way` it is the first one and just there. */
export type Move = { way?: 1 | -1; leaving: boolean }

/** Pages that follow each other in one place: the old one slides out, then the new one slides in (see Slide). */
export function usePages<Page>(first: Page) {
  const [{ page, ...move }, set] = useState<Move & { page: Page }>({ page: first, leaving: false })

  function show(next: Page, way: 1 | -1 = 1) {
    if (reducedMotion()) return set({ page: next, way, leaving: false })
    set((old) => ({ ...old, way, leaving: true }))
    setTimeout(() => set({ page: next, way, leaving: false }), LEAVE)
  }

  return { page, move: move as Move, show }
}
