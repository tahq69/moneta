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

/** A moment ("2026-03-05T10:00:00Z") as date and time on this device's clock. */
export function formatDateTime(isoTime: string, language: string): string {
  return new Intl.DateTimeFormat(localeFor(language), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(isoTime))
}
