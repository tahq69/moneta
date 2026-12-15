import { EllipsisIcon } from 'lucide-react'

import { useSections } from './shared'

/** The sections. Phones show four and keep the rest behind "More". */
export function Dock({ current }: { current?: string }) {
  const sections = useSections(current)
  return (
    <>
      <nav className="dock" aria-label="Sections">
        {sections.map(({ label, link, Icon }) => (
          <a key={label} {...link}>
            <Icon aria-hidden />
            <span>{label}</span>
          </a>
        ))}
        <button type="button" popoverTarget="more-sections">
          <EllipsisIcon aria-hidden />
          <span>More</span>
        </button>
      </nav>
      <div id="more-sections" popover="auto" className="more" role="group" aria-label="More sections">
        {sections.slice(4).map(({ label, link, Icon }) => (
          <a key={label} {...link}>
            <Icon aria-hidden />
            {label}
          </a>
        ))}
      </div>
    </>
  )
}
