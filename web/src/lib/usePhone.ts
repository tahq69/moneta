import { useSyncExternalStore } from 'react'

const query = () => window.matchMedia('(max-width: 47.99rem)') // below Tailwind's `md`

function subscribe(onChange: () => void) {
  const media = query()
  media.addEventListener('change', onChange)
  return () => media.removeEventListener('change', onChange)
}

/** For the few things CSS cannot switch, such as the edge a sheet slides in from. */
export const usePhone = () => useSyncExternalStore(subscribe, () => query().matches)
