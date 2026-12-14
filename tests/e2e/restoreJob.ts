import type { Page } from '@playwright/test'

export async function restoreJob(page: Page, id: string): Promise<void> {
  const seed = await page.addInitScript(jobId => sessionStorage.setItem('audio-score-job', jobId), id)
  await page.goto('/')
  await seed.dispose()
}
