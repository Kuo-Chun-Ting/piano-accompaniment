const MINUTE = 60_000
const HOUR = 60 * MINUTE

export function formatScoreTime(updatedAt: string, now: Date): string {
  const time = new Date(updatedAt)
  const elapsed = now.getTime() - time.getTime()
  if (elapsed < MINUTE) return 'Just now'
  if (elapsed < HOUR) return `${Math.floor(elapsed / MINUTE)} min ago`
  if (isSameDay(time, now)) return `${Math.floor(elapsed / HOUR)} hr ago`
  if (isSameDay(time, new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1))) return 'Yesterday'
  const sameYear = time.getFullYear() === now.getFullYear()
  return time.toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(!sameYear && { year: 'numeric' }) })
}

function isSameDay(a: Date, b: Date): boolean {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
}
