import { expect, test } from '../fixtures/site'

test('test_scoreExamples_when_opened_from_home_and_shelf_then_play_locally_and_keep_one_edited_copy', async ({ page }) => {
  // Arrange
  const calls: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => { calls.push(route.request().url()); return route.abort() })
  await page.setViewportSize({ width: 390, height: 844 })
  const downloads: string[] = []
  page.on('request', request => {
    const path = new URL(request.url()).pathname
    if (path.startsWith('/examples/')) downloads.push(path)
  })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const toggle = page.getByRole('button', { name: 'Try an example' })
  const transcribe = page.getByRole('button', { name: 'Transcribe', exact: true })
  const back = page.getByRole('button', { name: 'Scores', exact: true })
  const newScore = page.getByRole('button', { name: 'New Score', exact: true })
  const rows = page.locator('#score-examples button')

  // Act & Assert: the original mix is available before adding anything to the shelf.
  await expect(toggle).toHaveAttribute('aria-expanded', 'false')
  await toggle.click()
  await expect(rows).toHaveCount(3)
  await expect(rows.last()).toBeInViewport()
  expect(downloads).toEqual([])
  await rows.last().click()
  const media = page.locator('.audio-preview audio')
  await page.getByRole('button', { name: 'Play', exact: true }).click()
  await expect.poll(() => media.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
  expect(downloads).toEqual(['/examples/unify.wav'])
  await page.getByRole('button', { name: 'Remove file' }).click()
  await expect(toggle).toHaveAttribute('aria-expanded', 'true')

  // Each shipped file must decode, render notation and include its isolated piano.
  const titles = ['Greensleeves', 'Gymnopédie No. 1', 'Unify']
  for (const [index, title] of titles.entries()) {
    if (index) {
      await newScore.click()
      await expect(toggle).toHaveAttribute('aria-expanded', 'false')
      const before = await toggle.boundingBox()
      await toggle.click()
      expect((await toggle.boundingBox())!.y).toBe(before!.y)
    }
    await rows.nth(index).click()
    await transcribe.click()
    await expect(page.locator('.score-title h2')).toHaveText(title)
    await expect(page.locator('.score-system svg').first()).toBeVisible()
    await page.getByLabel('Playback source', { exact: true }).click()
    await page.getByRole('menuitemradio', { name: 'Original Piano' }).click()
    await page.getByRole('button', { name: 'Play', exact: true }).click()
    await expect(page.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
    await back.click()
    await expect(page.locator('[data-test=score-tile]')).toHaveCount(index + 1)
  }

  // A second visit keeps a rename even across a reload.
  await page.locator('[data-test=score-tile]').filter({ hasText: 'Unify' }).hover()
  await page.getByRole('button', { name: 'Rename Unify' }).click()
  await page.getByRole('textbox', { name: 'Score name' }).fill('My arrangement')
  await page.locator('dialog.rename .primary').click()
  await expect(page.locator('.tile .title').first()).toHaveText('My arrangement')
  await page.reload()
  await newScore.click()
  await toggle.click()
  await rows.last().click()
  await transcribe.click()
  await expect(page.locator('.score-title h2')).toHaveText('My arrangement')
  await back.click()
  await expect(page.locator('[data-test=score-tile]')).toHaveCount(3)
  expect(await page.evaluate(() => localStorage.getItem('audio-score-job'))).toBeNull()
  expect(downloads.filter(path => path.endsWith('.score.json'))).toEqual([
    '/examples/greensleeves.score.json', '/examples/gymnopedie.score.json', '/examples/unify.score.json',
  ])
  expect(calls).toEqual([])
})

test('test_scoreExamples_when_score_unavailable_then_retries_without_upload_and_restores_after_deletion', async ({ page }) => {
  // Arrange
  const calls: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => { calls.push(route.request().url()); return route.abort() })
  await page.route('**/examples/greensleeves.score.json', route => route.fulfill({ status: 404 }), { times: 1 })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const toggle = page.getByRole('button', { name: 'Try an example' })
  const melody = page.getByRole('button', { name: /Piano melody/ })
  const transcribe = page.getByRole('button', { name: 'Transcribe', exact: true })

  // Act
  await toggle.click()
  await melody.click()
  await transcribe.click()

  // Assert
  await expect(page.getByRole('alert')).toContainText('Could not open this example')
  await transcribe.click()
  await expect(page.locator('.score-title h2')).toHaveText('Greensleeves')
  await page.getByRole('button', { name: 'Scores', exact: true }).click()
  await page.locator('[data-test=score-tile]').hover()
  await page.getByRole('button', { name: 'Delete Greensleeves' }).click()
  await page.locator('[data-test=confirm-delete]').click()
  await toggle.click()
  await melody.click()
  await transcribe.click()
  await expect(page.locator('.score-title h2')).toHaveText('Greensleeves')
  expect(calls).toEqual([])
})
