import { type ReactNode, useId } from 'react'

import { FieldLegend, FieldSet } from '@/components/ui/field'

type Props<Value> = {
  label: string
  /** The name is for screen readers and shows when the mouse rests on the picture. */
  options: { value: Value; name: string; picture: ReactNode }[]
  value: Value
  onValueChange: (value: Value) => void
}

/** One picture or colour out of many. One stop for the tab key; the arrows move inside. */
export function RadioGrid<Value extends string | number>({ label, options, value, onValueChange }: Props<Value>) {
  const id = useId()
  return (
    <FieldSet className="gap-0">
      <FieldLegend variant="label" className="mb-2">
        {label}
      </FieldLegend>
      <div className="-mx-1 grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-y-1">
        {options.map((option) => (
          <label
            key={option.value}
            title={option.name}
            className="relative grid size-11 cursor-pointer place-items-center justify-self-center rounded-full transition-colors hover:bg-accent has-checked:ring-2 has-checked:ring-foreground has-checked:ring-inset has-focus-visible:ring-3 has-focus-visible:ring-ring [&_svg]:size-5"
          >
            <input
              type="radio"
              name={id}
              aria-label={option.name}
              checked={option.value === value}
              onChange={() => onValueChange(option.value)}
              className="absolute inset-0 cursor-pointer appearance-none rounded-full outline-none"
            />
            {option.picture}
          </label>
        ))}
      </div>
    </FieldSet>
  )
}
