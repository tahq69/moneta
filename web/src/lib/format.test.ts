import { formatDate, formatMoney } from './format'

// Intl uses narrow no-break spaces in some locales; normalize for readable asserts.
const plain = (s: string) => s.replace(/[  ]/g, ' ')

describe('formatMoney', () => {
  it('formats cents in the UI locale', () => {
    expect(plain(formatMoney(123456, 'en'))).toBe('€1,234.56')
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
  })
})
