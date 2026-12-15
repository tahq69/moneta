import { createContext, useContext } from 'react'

/** The open sheet around a component, for lists that must open inside it. */
export const SheetElement = createContext<HTMLElement | null>(null)

export const useSheetElement = () => useContext(SheetElement) ?? undefined
