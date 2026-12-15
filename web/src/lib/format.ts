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
  }).format(cents / 100)
}

export function formatDate(isoDate: string, language: string): string {
  // Booked dates are calendar dates ("2026-03-05"); parse as UTC so the day never shifts.
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`)
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeZone: 'UTC' }).format(d)
}

/** The days from one to another, without repeating what they share: "1–31 Oct 2026". */
export function formatPeriod(from: string, to: string, language: string): string {
  const day = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`)
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeZone: 'UTC' }).formatRange(day(from), day(to))
}

/** A moment ("2026-03-05T10:00:00Z") as date and time on this device's clock. */
export function formatDateTime(isoTime: string, language: string): string {
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(isoTime))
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
