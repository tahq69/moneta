import { formatAmount, formatDate, formatDateTime, formatMoney, formatPeriod, parseAmount } from './format'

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

describe('formatPeriod', () => {
  it('does not repeat what both days share', () => {
    expect(plain(formatPeriod('2026-10-01', '2026-10-31', 'en'))).toBe('1–31 Oct 2026')
    expect(formatPeriod('2026-10-30', '2026-10-30', 'en')).toBe('30 Oct 2026')
  })
})

describe('parseAmount', () => {
  it.each([
    ['1234,56', 123456],
    ['1 234,56 €', 123456],
    ['€1,234.56', 123456],
    ['1.234.567,8', 123456780],
    ['1,234', 123400],
    ['12.5', 1250],
    ['0,07', 7],
    ['−20', -2000],
    ['-0', 0],
  ])('reads %s', (text, cents) => {
    expect(parseAmount(text)).toBe(cents)
  })

  it.each(['', 'abc', '1,2,3', '12.345,6,7', '1.2345', '--5', '99999999999999999'])('refuses "%s"', (text) => {
    expect(parseAmount(text)).toBeUndefined()
  })

  it.each(['en', 'lv', 'ru'])('reads back what formatAmount writes in %s', (language) => {
    for (const cents of [0, 5, -999, 123456789]) expect(parseAmount(formatAmount(cents, language))).toBe(cents)
  })
})
