type TranslateTime = (key: string, values?: Record<string, number>) => string

const MINUTE = 60_000
const HOUR = 60 * MINUTE

export function formatScoreTime(updatedAt: string, now: Date, locale: string, t: TranslateTime): string {
  const time = new Date(updatedAt)
  const elapsed = now.getTime() - time.getTime()
  if (elapsed < MINUTE) return t('library.now')
  if (elapsed < HOUR) return t('library.minutes', { count: Math.floor(elapsed / MINUTE) })
  if (isSameDay(time, now)) return t('library.hours', { count: Math.floor(elapsed / HOUR) })
  if (isSameDay(time, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return t('library.yesterday')
  const sameYear = time.getFullYear() === now.getFullYear()
  return time.toLocaleDateString(locale, { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) })
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}
