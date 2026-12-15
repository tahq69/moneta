import en from './en.json'
import lv from './lv.json'
import ru from './ru.json'

type Tree = { [key: string]: string | Tree }

const PLURALS = /_(zero|one|few|many|other)$/
const REQUIRED = { en: ['one', 'other'], lv: ['zero', 'one', 'other'], ru: ['one', 'few', 'many', 'other'] }

function flatten(tree: Tree, prefix = ''): [string, string][] {
  return Object.entries(tree).flatMap(([key, value]) =>
    typeof value === 'string' ? [[prefix + key, value] as [string, string]] : flatten(value, `${prefix}${key}.`),
  )
}

const variables = (text: string) => [...text.matchAll(/{{(\w+)}}/g)].map((m) => m[1]).sort()

describe.each([
  ['lv', lv],
  ['ru', ru],
] as const)('%s texts', (language, tree) => {
  const english = new Map(flatten(en).map(([k, v]) => [k.replace(PLURALS, ''), v]))
  const texts = flatten(tree)

  it('has the same keys as English', () => {
    expect(new Set(texts.map(([k]) => k.replace(PLURALS, '')))).toEqual(new Set(english.keys()))
  })

  it('has no empty text and the same variables as English', () => {
    for (const [key, text] of texts) {
      expect(text.trim(), key).not.toBe('')
      expect(variables(text), key).toEqual(variables(english.get(key.replace(PLURALS, '')) ?? ''))
    }
  })

  it('has every plural form', () => {
    const keys = new Set(texts.map(([k]) => k))
    for (const key of keys) {
      if (!PLURALS.test(key)) continue
      for (const form of REQUIRED[language]) {
        expect(keys).toContain(`${key.replace(PLURALS, '')}_${form}`)
      }
    }
  })
})
