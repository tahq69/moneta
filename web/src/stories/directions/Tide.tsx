import '@fontsource-variable/onest'

import { CheckIcon, ChevronDownIcon } from 'lucide-react'
import { useState } from 'react'

import { balanceAfter, DAYS, FREE, GOAL, LOANS, monthsLeft, PLANNED, TODAY, TRANSACTIONS } from './data'
import { Dock } from './Dock'
import { CATEGORY_NAMES, lookOf } from './look'
import { Money } from './Money'
import { useMoney, useMonth, useMonthName } from './shared'
import './series.css'
import './tide.css'

const W = 1000
const H = 380
const FLOOR = 340 // zero euros
const days = Array.from({ length: DAYS }, (_, i) => i + 1)
const x = (day: number) => ((day - 1) / (DAYS - 1)) * W
const y = (day: number) => FLOOR - (balanceAfter(day) / 330000) * 290

/** A smooth line that never rises above or falls below the real values. */
const shore = days
  .map((d) => {
    if (d === 1) return `M 0 ${y(1)}`
    const middle = (x(d - 1) + x(d)) / 2
    return `C ${middle} ${y(d - 1)} ${middle} ${y(d)} ${x(d)} ${y(d)}`
  })
  .join(' ')
const water = `${shore} V ${H} H 0 Z`

const eventsOn = (day: number) =>
  day > TODAY ? PLANNED.filter((p) => p.day === day) : TRANSACTIONS.filter((t) => t.day === day)

/** The balance is a water level. Drag along the month; the rest of the page lies under the surface. */
export function Tide() {
  const money = useMoney()
  const month = useMonth()
  const [day, setDay] = useState(TODAY)
  const [opened, setOpened] = useState<string | null>(null)

  const follow = (event: React.PointerEvent<HTMLDivElement>) => {
    const box = event.currentTarget.getBoundingClientRect()
    const at = (event.clientX - box.left) / box.width
    setDay(Math.min(DAYS, Math.max(1, Math.round(at * (DAYS - 1)) + 1)))
  }
  const when = day === TODAY ? 'today' : day < TODAY ? `on ${day} March` : `on ${day} March, if all goes to plan`

  return (
    <div className="direction tide">
      <Dock />
      <main>
        <div className="sky">
          <header>
            <h1>On your accounts {when}</h1>
            <p className="balance">
              <Money cents={balanceAfter(day)} />
            </p>
            <p>
              <b>{money(FREE)}</b> is free to spend after the bills still to come.
            </p>
          </header>
          <Sorter month={month} />
        </div>

        <div className="surface" onPointerMove={follow} onPointerDown={follow} onPointerLeave={() => setDay(TODAY)}>
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden>
            <defs>
              <linearGradient id="tide-ahead" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0.1" className="ahead" />
                <stop offset="1" className="base" />
              </linearGradient>
              <clipPath id="tide-past">
                <rect width={x(TODAY)} height={H} />
              </clipPath>
            </defs>
            <path d={water} fill="url(#tide-ahead)" />
            <path d={water} className="past" clipPath="url(#tide-past)" />
          </svg>
          <input
            type="range"
            aria-label="Day of the month"
            aria-valuetext={`${day} March, ${money(balanceAfter(day))}`}
            min={1}
            max={DAYS}
            value={day}
            onChange={(e) => setDay(Number(e.target.value))}
          />
          <div
            className="float"
            style={{ '--x': x(day) / W, '--y': y(day) / H } as React.CSSProperties}
            data-today={day === TODAY || undefined}
          >
            <i />
            <ul>
              {eventsOn(day).map((e) => (
                <li key={`${e.name}${e.cents}`}>
                  {e.name} <b>{money(e.cents)}</b>
                </li>
              ))}
              {eventsOn(day).length === 0 && <li>No payments</li>}
            </ul>
          </div>
          <div className="days" aria-hidden>
            {[1, 5, 10, 15, 20, 25, 31].map((d) => (
              <span key={d} style={{ '--x': x(d) / W } as React.CSSProperties}>
                {d}
              </span>
            ))}
          </div>
        </div>

        <div className="deep">
          <section>
            <h2>Where it went</h2>
            <ul>
              {month.categories.map(({ name, cents, rows }) => {
                const { Icon } = lookOf(name)
                const key = name ?? 'none'
                return (
                  <li key={key} data-opened={opened === key || undefined}>
                    <button
                      type="button"
                      aria-expanded={opened === key}
                      onClick={() => setOpened(opened === key ? null : key)}
                    >
                      <Icon aria-hidden />
                      <span>{name ?? 'No category yet'}</span>
                      <b>
                        <Money cents={cents} />
                      </b>
                      <ChevronDownIcon aria-hidden />
                      <i style={{ '--share': cents / month.categories[0].cents } as React.CSSProperties} />
                    </button>
                    <div className="unfold" inert={opened !== key}>
                      <ul>
                        {rows.map((r) => (
                          <li key={r.id}>
                            <span>{r.name}</span>
                            <small>{r.day} March</small>
                            <span>{money(-r.cents)}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
          <Payoff />
        </div>
      </main>
    </div>
  )
}

/** The one thing the app needs from you, one payment at a time. */
function Sorter({ month }: { month: ReturnType<typeof useMonth> }) {
  const money = useMoney()
  const next = month.open[0]
  if (!next) {
    return (
      <section className="sorter done" aria-live="polite">
        <CheckIcon aria-hidden />
        <h2>Everything is sorted</h2>
        <p>New payments show up here after the next import.</p>
      </section>
    )
  }
  return (
    <section className="sorter" key={next.id} aria-live="polite">
      <h2>What was this for?</h2>
      <p>
        {next.name}, <b>{money(-next.cents)}</b> on {next.day} March
      </p>
      <div>
        {CATEGORY_NAMES.map((name) => {
          const { Icon, color } = lookOf(name)
          return (
            <button key={name} type="button" onClick={() => month.choose(next.id, name)}>
              <Icon aria-hidden style={{ color }} />
              {name}
            </button>
          )
        })}
      </div>
    </section>
  )
}

function Payoff() {
  const money = useMoney()
  const monthName = useMonthName()
  const [extra, setExtra] = useState(10000)
  const [car, kitchen] = LOANS
  const months = monthsLeft(car.left, car.monthly + extra)
  const sooner = car.months - months
  return (
    <section className="payoff">
      <h2>Debt-free sooner</h2>
      <p className="answer">
        {car.name} gone in <b>{monthName(months)}</b>
      </p>
      <p>{sooner > 0 ? `${sooner} ${sooner === 1 ? 'month' : 'months'} sooner than now` : 'This is the plan you have now'}</p>
      <label htmlFor="tide-extra">
        Pay extra every month <b>{money(extra)}</b>
      </label>
      <input
        id="tide-extra"
        type="range"
        min={0}
        max={50000}
        step={2500}
        value={extra}
        aria-valuetext={money(extra)}
        onChange={(e) => setExtra(Number(e.target.value))}
        style={{ '--fill': `${extra / 500}%` } as React.CSSProperties}
      />
      <dl>
        {[car, kitchen].map((loan) => (
          <div key={loan.name}>
            <dt>{loan.name}</dt>
            <dd>
              {money(loan.left)} left
              <i style={{ '--share': 1 - loan.left / loan.total } as React.CSSProperties} />
            </dd>
          </div>
        ))}
        <div>
          <dt>Saving for the {GOAL.name.toLowerCase()}</dt>
          <dd>
            {money(GOAL.saved)} of {money(GOAL.target)}
            <i style={{ '--share': GOAL.saved / GOAL.target } as React.CSSProperties} />
          </dd>
        </div>
      </dl>
    </section>
  )
}
