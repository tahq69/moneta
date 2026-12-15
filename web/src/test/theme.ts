import index from '@/index.css?raw'
import palette from '@/palette.css?raw'

/** Reads our colours out of the style sheets, for the contrast test and the palette page in Storybook. */

export type Theme = 'light' | 'dark'
type Color = { rgb: number[]; alpha: number }

/** The tokens of the first block that starts with `selector {`, as they are written. */
function block(css: string, selector: string): Record<string, string> {
  const text = css.replaceAll('\r\n', '\n')
  const start = text.indexOf(`\n${selector} {`)
  const body = text.slice(start, text.indexOf('\n}', start))
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2]]))
}

const light = { ...block(palette, ':root'), ...block(index, ':root') }
export const themes: Record<Theme, Record<string, string>> = {
  light,
  dark: { ...light, ...block(palette, '.dark'), ...block(index, '.dark') },
}

/** The steps of the palette in their order, such as "mint-700". */
export const steps = Object.keys(block(palette, ':root'))

export const styles = index

/** The step a token stands for; undefined for mixed colours. */
export function stepOf(theme: Theme, token: string): string | undefined {
  if (steps.includes(token)) return token
  const next = themes[theme][token]?.match(/^var\(--([\w-]+)\)$/)
  return next ? stepOf(theme, next[1]) : undefined
}

export function color(theme: Theme, token: string): Color {
  const value = themes[theme][token] ?? ''
  const hex = value.match(/^#(..)(..)(..)$/)
  if (hex) return { rgb: hex.slice(1).map((part) => parseInt(part, 16)), alpha: 1 }
  const other = value.match(/^var\(--([\w-]+)\)$/)
  if (other) return color(theme, other[1])
  const mix = value.match(/^color-mix\(in srgb, var\(--([\w-]+)\) (\d+)%, transparent\)$/)
  if (mix) return { ...color(theme, mix[1]), alpha: Number(mix[2]) / 100 }
  throw new Error(`cannot read the colour ${token}: ${value}`)
}

export const over = (top: Color, below: number[]) => below.map((c, i) => c * (1 - top.alpha) + top.rgb[i] * top.alpha)

function luminance(rgb: number[]) {
  const [r, g, b] = rgb.map((c) => (c / 255 <= 0.04045 ? c / 255 / 12.92 : ((c / 255 + 0.055) / 1.055) ** 2.4))
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

/** From 1 (the same) to 21 (black on white). Text needs 4.5. */
export function contrast(a: number[], b: number[]) {
  const [dark, bright] = [luminance(a), luminance(b)].sort((x, y) => x - y)
  return (bright + 0.05) / (dark + 0.05)
}
