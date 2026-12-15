import '@fontsource-variable/geologica'

import { useState } from 'react'

import { FREE, GOAL, INCOME, LOANS, monthsLeft, PLANNED, STILL_TO_COME, type Transaction } from './data'
import { Dock } from './Dock'
import { CATEGORY_NAMES, lookOf } from './look'
import { Money } from './Money'
import { useMoney, useMonth, useMonthName } from './shared'
import './series.css'
import './aura.css'

const TABS = ['Payments', 'Coming up', 'Loans'] as const
const GAP = 0.4 // percent of the ring

/** One ring holds the month's income. Choosing a part of it tints the whole room. */
export function Aura() {
  const money = useMoney()
  const month = useMonth()
  const [chosen, setChosen] = useState<string | null>(null)
  const [tab, setTab] = useState(0)
  const [step, setStep] = useState(1) // which way the panel moves

  const parts = [
    ...month.categories.map((c) => ({ key: c.name ?? 'No category yet', cents: c.cents, color: lookOf(c.name).color })),
    { key: 'Bills still to come', cents: STILL_TO_COME, color: 'var(--later)' },
  ]
  let used = 0
  const arcs = parts.map((p) => {
    const size = (p.cents / INCOME) * 100
    used += size
    return { ...p, size, at: used - size }
  })
  const part = parts.find((p) => p.key === chosen)

  const go = (next: number) => {
    setStep(next > tab ? 1 : -1)
    setTab(next)
  }
  const choose = (key: string) => {
    setChosen(chosen === key ? null : key)
    go(key === 'Bills still to come' && chosen !== key ? 1 : 0)
  }
  const rows = part ? month.rows.filter((r) => (r.category ?? 'No category yet') === chosen) : month.rows

  return (
    <div className="direction aura" style={{ '--tint': part?.color ?? 'var(--calm)' } as React.CSSProperties}>
      <Dock />
      <main>
        <section className="room">
          <h1>March</h1>
          <div className="wheel">
            <svg viewBox="0 0 400 400" aria-hidden>
              <circle
                className="track"
                cx="200"
                cy="200"
                r="162"
                pathLength="100"
                strokeDasharray={`${100 - used - GAP} 100`}
                strokeDashoffset={-used}
              />
              {arcs.map((a) => (
                <circle
                  key={a.key}
                  cx="200"
                  cy="200"
                  r="162"
                  pathLength="100"
                  stroke={a.color}
                  strokeDasharray={`${Math.max(0.4, a.size - GAP)} 100`}
                  strokeDashoffset={-a.at}
                  data-on={a.key === chosen || undefined}
                  data-off={(part && a.key !== chosen) || undefined}
                  onClick={() => choose(a.key)}
                />
              ))}
            </svg>
            <div aria-live="polite">
              <p>{part ? part.key : 'Free to spend'}</p>
              <p className="amount">
                <Money cents={part?.cents ?? FREE} />
              </p>
              <p>of {money(INCOME)} that came in</p>
            </div>
          </div>
          <div className="parts" role="group" aria-label="Parts of the month">
            {parts.map((p) => (
              <button key={p.key} type="button" aria-pressed={p.key === chosen} onClick={() => choose(p.key)}>
                <i style={{ background: p.color }} />
                {p.key}
              </button>
            ))}
          </div>
        </section>

        <section className="glass" aria-label="Details">
          <div className="tabs" role="tablist" style={{ '--at': tab } as React.CSSProperties}>
            {TABS.map((name, i) => (
              <button
                key={name}
                type="button"
                role="tab"
                id={`aura-tab-${i}`}
                aria-selected={i === tab}
                aria-controls="aura-panel"
                onClick={() => go(i)}
              >
                {name}
              </button>
            ))}
          </div>
          <div
            key={`${tab}${chosen}`}
            id="aura-panel"
            className="panel"
            role="tabpanel"
            aria-labelledby={`aura-tab-${tab}`}
            tabIndex={0}
            style={{ '--step': step } as React.CSSProperties}
          >
            {tab === 0 && <Payments rows={rows} choose={month.choose} />}
            {tab === 1 && <Coming />}
            {tab === 2 && <Loans />}
          </div>
        </section>
      </main>
    </div>
  )
}

function Payments({ rows, choose }: { rows: Transaction[]; choose: (id: number, category: string) => void }) {
  const money = useMoney()
  const [asking, setAsking] = useState<number | null>(null)
  if (rows.length === 0) return <p className="note">Nothing here any more. Every payment has a category.</p>
  return (
    <ul className="rows">
      {rows.map((r) => {
        const { Icon, color } = lookOf(r.category)
        return (
          <li key={r.id}>
            <div>
              <Icon aria-hidden style={{ '--own': color } as React.CSSProperties} />
              <span>
                {r.name}
                <small>{r.day} March</small>
              </span>
              {!r.category && (
                <button
                  type="button"
                  className="ask"
                  aria-expanded={asking === r.id}
                  onClick={() => setAsking(asking === r.id ? null : r.id)}
                >
                  Sort it
                </button>
              )}
              <b data-in={r.cents > 0 || undefined}>{money(r.cents)}</b>
            </div>
            {asking === r.id && !r.category && (
              <div className="chips">
                {CATEGORY_NAMES.map((name) => (
                  <button key={name} type="button" onClick={() => choose(r.id, name)}>
                    <i style={{ background: lookOf(name).color }} />
                    {name}
                  </button>
                ))}
              </div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function Coming() {
  const money = useMoney()
  return (
    <>
      <ul className="rows">
        {PLANNED.map((p) => (
          <li key={p.day}>
            <div>
              <strong>{p.day}</strong>
              <span>
                {p.name}
                <small>in {p.day - 18} days</small>
              </span>
              <b>{money(p.cents)}</b>
            </div>
          </li>
        ))}
      </ul>
      <p className="note">Your accounts cover all of it, with {money(FREE)} of this month’s income to spare.</p>
    </>
  )
}

function Loans() {
  const money = useMoney()
  const monthName = useMonthName()
  const [extra, setExtra] = useState(10000)
  const months = monthsLeft(LOANS[0].left, LOANS[0].monthly + extra)
  return (
    <div className="loans">
      {LOANS.map((l, i) => (
        <div key={l.name}>
          <p>
            {l.name}
            <b>{money(l.left)}</b>
          </p>
          <i style={{ '--share': 1 - l.left / l.total, '--own': 'var(--c2)' } as React.CSSProperties} />
          <small>Gone in {monthName(i === 0 ? months : l.months)}</small>
        </div>
      ))}
      <label>
        Put {money(extra)} more into the car loan every month
        <input
          type="range"
          min={0}
          max={50000}
          step={2500}
          value={extra}
          aria-valuetext={money(extra)}
          onChange={(e) => setExtra(Number(e.target.value))}
          style={{ '--fill': `${extra / 500}%` } as React.CSSProperties}
        />
      </label>
      <div>
        <p>
          {GOAL.name}
          <b>
            {money(GOAL.saved)} of {money(GOAL.target)}
          </b>
        </p>
        <i style={{ '--share': GOAL.saved / GOAL.target, '--own': 'var(--c4)' } as React.CSSProperties} />
        <small>Ready in {monthName(GOAL.months)}</small>
      </div>
    </div>
  )
}
