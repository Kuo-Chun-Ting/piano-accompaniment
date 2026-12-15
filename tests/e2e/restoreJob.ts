import type { Page } from '@playwright/test'

export async function restoreJob(page: Page, id: string): Promise<void> {
  const seed = await page.addInitScript(jobId => localStorage.setItem('audio-score-job', JSON.stringify({ id: jobId, acceptedAt: Date.now() })), id)
  await page.goto('/')
  await seed.dispose()
}
