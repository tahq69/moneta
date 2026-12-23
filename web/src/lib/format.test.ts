import {
  formatAmount,
  formatDate,
  formatDateTime,
  formatShortDay,
  formatSize,
  formatWhen,
  formatDay,
  formatInDays,
  formatMoney,
  formatMonth,
  formatPeriod,
  formatRate,
  parseAmount,
} from './format'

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

  it('has no minus for nothing', () => {
    expect(plain(formatMoney(-0, 'en'))).toBe('€0.00')
  })

  it('rejects non-integer cents', () => {
    expect(() => formatMoney(1.5, 'en')).toThrow()
  })
})

it('writes a yearly rate without zeros at the end', () => {
  expect(formatRate(1290, 'en')).toBe('12.9%')
  expect(formatRate(400, 'en')).toBe('4%')
  expect(plain(formatRate(405, 'lv'))).toMatch(/^4,05 ?%$/)
})

describe('formatDate', () => {
  it('does not shift calendar dates', () => {
    expect(formatDate('2026-03-05', 'en')).toBe('5 Mar 2026')
    expect(formatDate('2026-03-05', 'lv')).toBe('2026. gada 5. marts')
  })
})

it('leaves out the year in a list about one month', () => {
  expect(formatShortDay('2026-03-05', 'en')).toBe('5 Mar')
  expect(formatShortDay('2026-11-05', 'lv')).toBe('5. nov.')
  expect(formatShortDay('2026-11-05', 'ru')).toBe('5 нояб.')
})

it('says in words how far away a day is', () => {
  expect(formatInDays(0, 'en')).toBe('today')
  expect(formatInDays(1, 'en')).toBe('tomorrow')
  expect(formatInDays(15, 'en')).toBe('in 15 days')
  expect(formatInDays(6, 'lv')).toBe('pēc 6 dienām')
  expect(formatInDays(21, 'ru')).toBe('через 21 день')
})

describe('formatDateTime', () => {
  it('shows the time on this device', () => {
    const local = new Date(2026, 2, 5, 14, 30).toISOString()
    expect(formatDateTime(local, 'en')).toBe('5 Mar 2026, 14:30')
  })
})

describe('formatWhen', () => {
  const at = (day: number) => new Date(2026, 10, day, 8, 12).toISOString()

  it('names today and yesterday, and dates the rest', () => {
    expect(formatWhen(at(30), '2026-11-30', 'en')).toBe('today, 08:12')
    expect(formatWhen(at(29), '2026-11-30', 'lv')).toBe('vakar, 08:12')
    expect(formatWhen(at(28), '2026-11-30', 'en')).toBe('28 Nov 2026, 08:12')
  })
})

it('writes the size of a file', () => {
  expect(plain(formatSize(2_430_000, 'en'))).toBe('2.4 MB')
  expect(plain(formatSize(2_430_000, 'lv'))).toBe('2,4 MB')
  expect(plain(formatSize(900, 'en'))).toBe('0.1 MB')
})

describe('formatPeriod', () => {
  it('does not repeat what both days share', () => {
    // Newer versions of Node and the browsers put thin spaces around the dash.
    expect(plain(formatPeriod('2026-10-01', '2026-10-31', 'en'))).toMatch(/^1\s?–\s?31 Oct 2026$/)
    expect(formatPeriod('2026-10-30', '2026-10-30', 'en')).toBe('30 Oct 2026')
  })
})

it('writes months and days as headings', () => {
  expect(formatMonth('2026-11', 'en')).toBe('November 2026')
  expect(plain(formatMonth('2026-11', 'lv'))).toMatch(/^2026\. g.* novembris$/)
  expect(plain(formatMonth('2026-11', 'ru'))).toMatch(/^Ноябрь 2026/)
  expect(formatDay('2026-11-30', 'en')).toMatch(/^Monday,? 30 November$/)
  expect(formatDay('2026-11-30', 'lv')).toMatch(/^Pirmdiena/)
  expect(formatDay('2026-11-30', 'en', true)).toMatch(/2026/)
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
