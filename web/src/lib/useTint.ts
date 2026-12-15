import { useEffect } from 'react'

/** Gives the light behind the page this colour (a variable of the palette) while the component is shown. */
export function useTint(color?: string) {
  useEffect(() => {
    if (!color) return
    const { style } = document.documentElement
    style.setProperty('--tint', color)
    return () => void style.removeProperty('--tint')
  }, [color])
}
