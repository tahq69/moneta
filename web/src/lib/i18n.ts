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

void i18n.use(initReactI18next).init({
  resources: { en: { translation: en }, lv: { translation: lv }, ru: { translation: ru } },
  lng: 'en',
  fallbackLng: 'en',
  interpolation: { escapeValue: false },
})

export default i18n
