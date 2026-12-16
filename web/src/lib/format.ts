// Shared formatters. Money is always integer cents (negative = money out);
// dates use the UI language's locale. Never format money or dates elsewhere.

const LOCALES: Record<string, string> = { en: 'en-GB', lv: 'lv-LV', ru: 'ru-RU' }

export function localeFor(language: string): string {
  return LOCALES[language] ?? LOCALES.en
}

export function formatMoney(cents: number, language: string, currency = 'EUR'): string {
  if (!Number.isInteger(cents)) {
    throw new Error(`formatMoney expects integer cents, got ${cents}`)
  }
  return new Intl.NumberFormat(localeFor(language), {
    style: 'currency',
    currency,
  }).format((cents || 0) / 100) // a sum turned around can be -0, which would show as "-€0.00"
}

export function formatDate(isoDate: string, language: string): string {
  // Booked dates are calendar dates ("2026-03-05"); parse as UTC so the day never shifts.
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(d)
}

/** "5 Mar", where everything around it is about the same month. */
export function formatShortDay(isoDate: string, language: string): string {
  const day = new Intl.DateTimeFormat(localeFor(language), { day: 'numeric', month: 'short', timeZone: 'UTC' })
  return day.format(new Date(`${isoDate}T00:00:00Z`))
}

/** "in 3 days", "tomorrow", "today". */
export function formatInDays(days: number, language: string): string {
  return new Intl.RelativeTimeFormat(localeFor(language), { numeric: 'auto' }).format(days, 'day')
}

/** The days from one to another, without repeating what they share: "1–31 Oct 2026". */
export function formatPeriod(from: string, to: string, language: string): string {
  const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(day(from), day(to))
}

/** Latvian and Russian write months and weekdays small, also where they stand alone as a heading. */
const capital = (text: string, language: string) => text.charAt(0).toLocaleUpperCase(localeFor(language)) + text.slice(1)

/** "November 2026" for "2026-11", as a heading. */
export function formatMonth(month: string, language: string): string {
  const name = new Intl.DateTimeFormat(localeFor(language), { month: 'long', year: 'numeric', timeZone: 'UTC' })
  return capital(name.format(new Date(`${month}-01T00:00:00Z`)), language)
}

/** "Monday 30 November" as a heading, with the year when the list is about more than one. */
export function formatDay(isoDate: string, language: string, year = false): string {
  const day = new Intl.DateTimeFormat(localeFor(language), {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: year ? 'numeric' : undefined,
    timeZone: 'UTC',
  })
  return capital(day.format(new Date(`${isoDate}T00:00:00Z`)), language)
}

/** A yearly rate in hundredths of a percent: 1290 is "12.9%". */
export function formatRate(rate: number, language: string): string {
  return new Intl.NumberFormat(localeFor(language), { style: 'percent', maximumFractionDigits: 2 }).format(rate / 10_000)
}

/** A moment ("2026-03-05T10:00:00Z") as date and time on this device's clock. */
export function formatDateTime(isoTime: string, language: string): string {
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(isoTime))
}

/** The day on this device of a moment in UTC: "2026-11-30". */
export function localDay(isoTime: string): string {
  const at = new Date(isoTime)
  return [at.getFullYear(), at.getMonth() + 1, at.getDate()].map((part) => String(part).padStart(2, '0')).join('-')
}

/** "today, 08:12" and "yesterday, 08:12" inside a sentence; longer ago with the date. */
export function formatWhen(isoTime: string, today: string, language: string): string {
  const days = Math.round((Date.parse(localDay(isoTime)) - Date.parse(today)) / 864e5)
  if (days !== 0 && days !== -1) return formatDateTime(isoTime, language)
  const time = new Intl.DateTimeFormat(localeFor(language), { timeStyle: 'short' }).format(new Date(isoTime))
  return `${formatInDays(days, language)}, ${time}`
}

/** "2.4 MB" */
export function formatSize(bytes: number, language: string): string {
  const size = { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 } as const
  return new Intl.NumberFormat(localeFor(language), size).format(Math.max(0.1, bytes / 1e6))
}

/** An amount as people type it into a field: no currency sign, no groups ("1234,56"). */
export function formatAmount(cents: number, language: string): string {
  return new Intl.NumberFormat(localeFor(language), { minimumFractionDigits: 2, useGrouping: false }).format(cents / 100)
}

/**
 * Reads a typed or pasted amount as cents: "1 234,56", "€1,234.5", "−20". Undefined if it is not an amount.
 * A point or a comma before one or two last digits starts the cents; before three it groups thousands.
 */
export function parseAmount(text: string): number | undefined {
  const plain = text.replace(/[\s€]/g, '').replace(/^[−–]/, '-')
  const match = /^(-?)(\d+|\d{1,3}(?:([.,'])\d{3})(?:\3\d{3})*)(?:[.,](\d{1,2}))?$/.exec(plain)
  if (!match) return undefined
  const [, minus, whole, , cents = ''] = match
  const value = Number(whole.replace(/\D/g, '') + cents.padEnd(2, '0'))
  if (!Number.isSafeInteger(value)) return undefined
  return minus && value ? -value : value
}
