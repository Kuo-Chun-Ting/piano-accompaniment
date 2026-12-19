import { createI18n } from 'vue-i18n'
import type { App } from 'vue'
import en from '../../locales/en.json'
import zhTW from '../../locales/zh-TW.json'

export const messages = { en, 'zh-TW': zhTW }
export type ErrorCode = keyof typeof en.errors
export type Language = keyof typeof messages
export const languageNames: Record<Language, string> = { en: 'English', 'zh-TW': '繁體中文' }
export const LANGUAGE_STORAGE_KEY = 'language'

export function installI18n(app: App): void {
  app.use(createI18n({ legacy: false, locale: 'en', fallbackLocale: 'en', messages }))
}

export function browserLanguage(preferences: readonly string[]): Language {
  for (const preference of preferences) {
    const language = preference.toLowerCase().split('-')[0]
    if (language === 'zh') return 'zh-TW'
    if (language === 'en') return 'en'
  }
  return 'en'
}

export function resolveLanguage(stored: string | null, preferred: Language): Language {
  return stored && Object.hasOwn(messages, stored) ? stored as Language : preferred
}

export function storedLanguage(selected: Language, preferred: Language): Language | null {
  return selected === preferred ? null : selected
}
