import { expect, test } from '../fixtures/site'

test('test_scoreExamples_when_opened_then_all_three_render_and_play_without_api', async ({ page }) => {
  // Arrange
  const calls: string[] = []
  await page.route(url => url.pathname.startsWith('/api/'), route => { calls.push(route.request().url()); return route.abort() })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  const button = (name: string) => page.getByRole('button', { name, exact: true })
  const titles = ['Greensleeves', 'Gymnopédie No. 1', 'Unify']
  const durations = ['00:34', '00:44', '00:47']
  const examples = button('Try an example')

  // Act & Assert
  for (const [index, title] of titles.entries()) {
    if (index) await button('New Score').click()
    await examples.click()
    await expect(button('Back')).toBeFocused()
    if (index === 1) {
      await page.keyboard.press('Escape')
      await expect(examples).toBeFocused()
      await examples.click()
    }
    const row = page.locator('#score-examples button').nth(index)
    await row.click()
    await expect(page.locator('.audio-preview .duration')).toHaveText(durations[index]!)
    await button('Play').click()
    const preview = page.locator('.audio-preview audio')
    await expect.poll(() => preview.evaluate((audio: HTMLAudioElement) => audio.currentTime)).toBeGreaterThan(0)
    if (index === 0) {
      await button('Choose another example').click()
      await expect(row).toBeFocused()
      await expect(preview).toHaveCount(0)
      await row.click()
    }
    await button('Open example score').click()
    await expect(page.locator('.score-title h2')).toHaveText(title)
    await expect(page.locator('.score-system svg').first()).toBeVisible()
    await page.getByLabel('Playback source', { exact: true }).click()
    await page.getByRole('menuitemradio', { name: 'Original Piano' }).click()
    await button('Play').click()
    await expect.poll(async () => Number(await page.getByLabel('Playback progress').inputValue())).toBeGreaterThan(0)
    await button('Score Shelf').click()
  }
  expect(calls).toEqual([])
})
