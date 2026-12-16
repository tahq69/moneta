import type { Language } from '@/lib/i18n'

// What Settings → General and "What is new" show (docs/spec.md §6.11, §9.3, §9.4). The pages get this as props; when the
// API of M9 exists, its generated types replace the ones here.

export type PhoneAccess = {
  /** Moneta listens on the network of the home, and not only on this computer. */
  on: boolean
  /** "http://192.168.1.24:47800". Missing while there is no network. */
  address?: string
  /** Why phones will not get through. */
  problem?:
    /** This computer has no network. */
    | 'offline'
    /** Windows takes the network for a public one, as in a café, and lets nobody in. */
    | 'public'
    /** Somebody pressed "Cancel" when Windows asked. */
    | 'blocked'
}

export type Computer = {
  /** Of the login page and of new members. */
  language: Language
  startWithWindows: boolean
  dataFolder: string
  phone: PhoneAccess
}

/** A version with what it brought, in the language of the user. */
export type Release = {
  version: string
  /** "2026-11-28" */
  date: string
  notes: {
    text: string
    /** The page where people can see it. */
    to?: string
  }[]
}
