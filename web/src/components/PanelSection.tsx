import { type ReactNode, useId } from 'react'

type Props = { title: ReactNode; description?: string; children?: ReactNode }

/** A titled part of a Panel. */
export function PanelSection({ title, description, children }: Props) {
  const id = useId()
  return (
    <section aria-labelledby={id} className="not-first:mt-12">
      <h2 id={id} className="text-xl font-medium tracking-tight text-balance">
        {title}
      </h2>
      {description && <p className="mt-1 text-muted-foreground">{description}</p>}
      {children && <div className="mt-6">{children}</div>}
    </section>
  )
}
