import { onThisPc } from '@/lib/device'

it('knows the computer from a phone by the address', () => {
  expect(onThisPc('127.0.0.1')).toBe(true)
  expect(onThisPc('localhost')).toBe(true)
  expect(onThisPc('192.168.1.24')).toBe(false)
})
