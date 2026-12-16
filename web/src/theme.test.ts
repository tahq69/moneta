import { color, contrast, over, styles, themes, type Theme } from '@/test/theme'

const tints = ['tint', ...Array.from({ length: 8 }, (_, i) => `series-${i + 1}`)]

// The browser's accessibility check cannot judge text on a gradient, so this does it.
describe.each(['light', 'dark'] satisfies Theme[])('text on the light, %s', (theme) => {
  const ground = color(theme, 'background').rgb
  const glow = parseInt(themes[theme].glow) / 100

  it.each(tints)('is readable when the light is %s', (tint) => {
    const brightest = over({ ...color(theme, tint), alpha: glow }, ground)
    const glass = over(color(theme, 'glass'), brightest)
    for (const text of ['foreground', 'muted-foreground']) {
      expect(contrast(color(theme, text).rgb, brightest), text).toBeGreaterThanOrEqual(4.5)
    }
    for (const text of ['foreground', 'muted-foreground', 'faint-foreground', 'positive', 'negative', 'destructive', 'warning']) {
      expect(contrast(color(theme, text).rgb, glass), `${text} on glass`).toBeGreaterThanOrEqual(4.5)
    }
  })

  it.each(['positive', 'negative', 'warning'])('is readable on a %s message', (tone) => {
    const surface = color(theme, `${tone}-soft`).rgb
    for (const text of ['foreground', 'muted-foreground', tone]) {
      expect(contrast(color(theme, text).rgb, surface), text).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('is readable in the warm corner', () => {
    const corner = over({ ...color(theme, 'warm'), alpha: 0.75 }, ground)
    expect(contrast(color(theme, 'muted-foreground').rgb, corner)).toBeGreaterThanOrEqual(4.5)
  })
})

it('takes every colour from the palette', () => {
  // @property cannot refer to another token, so the first value of --tint is written out.
  const rules = styles.replace(/@property[^}]+}/, '')
  expect(rules.match(/#[0-9a-f]{3,8}\b|\b(rgb|hsl|oklch)a?\([^)]*\)/gi)).toBeNull()
})
