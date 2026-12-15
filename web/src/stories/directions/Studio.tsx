import { ArrowDownLeftIcon, ArrowUpRightIcon, ChevronLeftIcon, ChevronRightIcon, CornerDownLeftIcon, SearchIcon, XIcon } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'

import { FREE, INCOME, LOANS, SPENT } from './data'
import { Dock } from './Dock'
import { CATEGORY_NAMES, lookOf } from './look'
import { Money } from './Money'
import { useMoney, useMonth, useSections } from './shared'
import './series.css'
import './studio.css'

/** A fast work tool: one calm canvas, a panel that slides in, and a search that reaches everything. */
export function Studio() {
  const money = useMoney()
  const month = useMonth()
  const [only, setOnly] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const search = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const open = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== 'k' || !(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      if (!search.current?.open) search.current?.showModal()
    }
    addEventListener('keydown', open)
    return () => removeEventListener('keydown', open)
  }, [])

  const nameOf = (category: string | null) => category ?? 'No category'
  const rows = only ? month.rows.filter((r) => r.cents < 0 && nameOf(r.category) === only) : month.rows
  const selected = month.rows.find((r) => r.id === selectedId)
  const total = month.categories.reduce((sum, c) => sum + c.cents, 0)

  const choose = (category: string) => {
    if (!selected) return
    const next = selected.category ? undefined : month.open.find((r) => r.id !== selected.id)
    month.choose(selected.id, category)
    if (next) setSelectedId(next.id)
    if (only === 'No category' && !next) setOnly(null)
  }

  return (
    <div className="direction studio" data-detail={selected ? true : undefined}>
      <aside>
        <p className="brand">
          <img src="/favicon.svg" alt="" />
          Moneta
        </p>
        <button type="button" className="find" onClick={() => search.current?.showModal()}>
          <SearchIcon aria-hidden />
          <span>Search</span>
          <kbd>Ctrl K</kbd>
        </button>
        <Dock current="/transactions" />
        <div className="loans">
          {LOANS.map((l) => (
            <p key={l.name}>
              {l.name}
              <span>{money(l.left)}</span>
              <i style={{ '--share': 1 - l.left / l.total } as React.CSSProperties} />
            </p>
          ))}
        </div>
      </aside>

      <main>
        <header>
          <h1>March 2026</h1>
          <button type="button" aria-label="Previous month">
            <ChevronLeftIcon />
          </button>
          <button type="button" aria-label="Next month">
            <ChevronRightIcon />
          </button>
          {month.open.length > 0 && (
            <button type="button" className="primary" onClick={() => setSelectedId(month.open[0].id)}>
              Sort {month.open.length} {month.open.length === 1 ? 'payment' : 'payments'}
            </button>
          )}
        </header>

        <div className="scroll">
          <div className="sums">
            <p>
              <span>Free until April</span>
              <b>{money(FREE)}</b>
            </p>
            <p>
              <span>
                <ArrowDownLeftIcon aria-hidden /> Came in
              </span>
              {money(INCOME)}
            </p>
            <p>
              <span>
                <ArrowUpRightIcon aria-hidden /> Went out
              </span>
              {money(SPENT)}
            </p>
          </div>

          <div className="bar" aria-hidden>
            {month.categories.map((c) => (
              <i
                key={c.name}
                data-off={(only && nameOf(c.name) !== only) || undefined}
                style={{ background: lookOf(c.name).color, flexGrow: c.cents / total }}
              />
            ))}
          </div>
          <div className="legend" role="group" aria-label="Show one category">
            {month.categories.map((c) => {
              const name = nameOf(c.name)
              return (
                <button
                  key={name}
                  type="button"
                  aria-pressed={only === name}
                  onClick={() => setOnly(only === name ? null : name)}
                >
                  <i style={{ background: lookOf(c.name).color }} />
                  {name}
                  <small>
                    <Money cents={c.cents} />
                  </small>
                </button>
              )
            })}
          </div>

          <ul className="list" key={only}>
            {rows.map((r, i) => {
              const { Icon, color } = lookOf(r.category)
              return (
                <li key={r.id}>
                  {rows[i - 1]?.day !== r.day && <h2>{r.day === 18 ? 'Today' : r.day === 17 ? 'Yesterday' : `${r.day} March`}</h2>}
                  <button
                    type="button"
                    aria-current={r.id === selectedId || undefined}
                    onClick={() => setSelectedId(r.id === selectedId ? null : r.id)}
                  >
                    <Icon aria-hidden style={{ color }} />
                    <span>{r.name}</span>
                    <em data-open={!r.category || undefined}>{r.category ?? 'Needs a category'}</em>
                    <b data-in={r.cents > 0 || undefined}>{money(r.cents)}</b>
                  </button>
                </li>
              )
            })}
          </ul>
        </div>
      </main>

      <section className="detail" aria-label="Payment" inert={!selected}>
        {selected && (
          <div key={selected.id}>
            <button type="button" className="close" aria-label="Close" onClick={() => setSelectedId(null)}>
              <XIcon />
            </button>
            <h2>{selected.name}</h2>
            <p className="amount">{money(selected.cents)}</p>
            <p>{selected.day} March 2026, everyday account</p>
            {selected.cents < 0 && (
              <>
                <h3>{selected.category ? 'Category' : 'What was it for?'}</h3>
                <div>
                  {CATEGORY_NAMES.map((name) => {
                    const { Icon, color } = lookOf(name)
                    return (
                      <button key={name} type="button" aria-pressed={selected.category === name} onClick={() => choose(name)}>
                        <Icon aria-hidden style={{ color }} />
                        {name}
                      </button>
                    )
                  })}
                </div>
              </>
            )}
          </div>
        )}
      </section>

      <Search
        ref={search}
        rows={month.rows}
        onPayment={(id) => {
          setOnly(null)
          setSelectedId(id)
        }}
        onCategory={setOnly}
      />
    </div>
  )
}

function Search({
  ref,
  rows,
  onPayment,
  onCategory,
}: {
  ref: React.RefObject<HTMLDialogElement | null>
  rows: ReturnType<typeof useMonth>['rows']
  onPayment: (id: number) => void
  onCategory: (name: string) => void
}) {
  const money = useMoney()
  const sections = useSections()
  const [text, setText] = useState('')
  const matches = (name: string) => name.toLowerCase().includes(text.trim().toLowerCase())
  const results = [
    ...CATEGORY_NAMES.filter(matches).map((name) => ({
      key: name,
      name: `Show ${name.toLowerCase()}`,
      note: 'Category',
      ...lookOf(name),
      run: () => onCategory(name),
    })),
    ...sections
      .filter((s) => matches(s.label))
      .map((s) => ({ key: `go ${s.label}`, name: s.label, note: 'Go to', Icon: s.Icon, color: 'inherit', run: () => {} })),
    ...rows
      .filter((r) => text && matches(r.name))
      .map((r) => ({ key: `${r.id}`, name: r.name, note: `${r.day} March, ${money(r.cents)}`, ...lookOf(r.category), run: () => onPayment(r.id) })),
  ].slice(0, 8)
  const run = (result: (typeof results)[number] | undefined) => {
    if (!result) return
    result.run()
    ref.current?.close()
  }
  return (
    <dialog ref={ref} aria-label="Search" onClose={() => setText('')} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          run(results[0])
        }}
      >
        <SearchIcon aria-hidden />
        <input aria-label="Search" placeholder="Find a payment, a category or a page" value={text} onChange={(e) => setText(e.target.value)} />
      </form>
      <ul>
        {results.map((result) => (
          <li key={result.key}>
            <button type="button" onClick={() => run(result)}>
              <result.Icon aria-hidden style={{ color: result.color }} />
              <span>{result.name}</span>
              <small>{result.note}</small>
              <CornerDownLeftIcon aria-hidden />
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="none">Nothing called “{text}”. Try a shop name or a category.</li>}
      </ul>
    </dialog>
  )
}
