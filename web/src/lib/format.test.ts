import { formatDate, formatDateTime, formatMoney } from './format'

// Intl uses narrow no-break spaces in some locales; normalize for readable asserts.
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('formatMoney', () => {
  it('formats cents in the UI locale', () => {
    expect(plain(formatMoney(123456, 'en'))).toBe('€1,234.56')
    // Latvian groups thousands only from five digits up.
    expect(plain(formatMoney(123456, 'lv'))).toBe('1234,56 €')
    expect(plain(formatMoney(1234567, 'lv'))).toBe('12 345,67 €')
    expect(plain(formatMoney(123456, 'ru'))).toBe('1 234,56 €')
  })

  it('keeps the sign for money out', () => {
    expect(plain(formatMoney(-999, 'en'))).toBe('-€9.99')
  })

  it('rejects non-integer cents', () => {
    expect(() => formatMoney(1.5, 'en')).toThrow()
  })
})

describe('formatDate', () => {
  it('does not shift calendar dates', () => {
    expect(formatDate('2026-03-05', 'en')).toBe('5 Mar 2026')
    expect(formatDate('2026-03-05', 'lv')).toBe('2026. gada 5. marts')
  })
})

describe('formatDateTime', () => {
  it('shows the time on this device', () => {
    const local = new Date(2026, 2, 5, 14, 30).toISOString()
    expect(formatDateTime(local, 'en')).toBe('5 Mar 2026, 14:30')
  })
})
