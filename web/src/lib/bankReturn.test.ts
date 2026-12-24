import { describe, expect, it } from 'vitest'

import page from '../../../pages/bank/index.html?raw'

// The return page (spec §8.5) is a static file, so its one function is read out of it.
const source = /function monetaAddress[\s\S]*?\n {4}\}/.exec(page)![0]
const monetaAddress = new Function(`${source}; return monetaAddress`)() as (query: string) => string

describe('the page the bank comes back to', () => {
  it('sends the code on to Moneta on this PC', () => {
    expect(monetaAddress('?code=abc&state=47800.r4nd-om_&extra=1')).toBe('http://127.0.0.1:47800/settings/banks?code=abc&state=47800.r4nd-om_')
    expect(monetaAddress('?error=access_denied&state=l8080.x')).toBe('http://localhost:8080/settings/banks?state=l8080.x&error=access_denied')
  })

  it.each(['', '?code=abc', '?state=evil.example', '?state=99999.x', '?state=0.x', '?state=80@evil.example/.x', '?state=47800.x/../y', '?state=https://evil.example'])(
    'goes nowhere for %s',
    (query) => {
      expect(monetaAddress(query)).toBe('')
    },
  )
})
