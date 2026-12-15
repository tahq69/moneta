import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

import en from '@/locales/en.json'
import lv from '@/locales/lv.json'
import ru from '@/locales/ru.json'

// Every UI string lives in all three locales; English is the default and the fallback.
// Plural suffixes: en _one/_other, lv _zero/_one/_other (_zero also covers 10-20, 30, ...),
// ru _one/_few/_many/_other.
export const LANGUAGES = ['en', 'lv', 'ru'] as const
export type Language = (typeof LANGUAGES)[number]

// Each language is written in itself, so people find theirs whatever is on now.
export const LANGUAGE_NAMES: Record<Language, string> = {
  en: 'English',
  lv: 'Latviešu',
  ru: 'Русский',
}

const STORAGE_KEY = 'moneta.language'

function isLanguage(value: string | null): value is Language {
  return LANGUAGES.some((l) => l === value)
}

/** The language chosen in this browser before, if any. */
export function storedLanguage(): Language | undefined {
  const value = localStorage.getItem(STORAGE_KEY)
  return isLanguage(value) ? value : undefined
}

/** Switches the UI at once and remembers the choice in this browser. */
export function setLanguage(language: Language) {
  localStorage.setItem(STORAGE_KEY, language)
  void i18n.changeLanguage(language)
}

i18n.on('languageChanged', (language) => {
  document.documentElement.lang = language
})

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, lv: { translation: lv }, ru: { translation: ru } },
  lng: storedLanguage() ?? 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
