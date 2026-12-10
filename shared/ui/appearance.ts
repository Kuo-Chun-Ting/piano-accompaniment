export type Appearance = 'light' | 'dark'

export const APPEARANCE_STORAGE_KEY = 'appearance'

export function isAppearance(value: unknown): value is Appearance {
  return value === 'light' || value === 'dark'
}

export function resolveAppearance(stored: string | null, system: Appearance): Appearance {
  return isAppearance(stored) ? stored : system
}

/** Returns the appearance to store, or null when the result matches the system. */
export function toggleAppearance(current: Appearance, system: Appearance): Appearance | null {
  const next: Appearance = current === 'dark' ? 'light' : 'dark'
  return next === system ? null : next
}
