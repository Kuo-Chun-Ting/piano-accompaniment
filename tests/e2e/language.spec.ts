import { expect, test } from '../fixtures/site'

test.use({ locale: 'en-US', colorScheme: 'light' })

test('test_language_when_reloaded_then_restores_chinese_text_and_accessible_names', async ({ page }) => {
  // Arrange
  await page.goto('/')
  await expect(page.locator('html')).toHaveAttribute('lang', 'en')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  // Act
  await page.getByRole('button', { name: 'Language' }).click()
  await page.getByRole('menuitemradio', { name: '繁體中文' }).click()
  await expect(page.getByRole('menu')).toBeHidden()
  await page.reload()
  // Assert
  await expect(page.locator('html')).toHaveAttribute('lang', 'zh-TW')
  await expect(page.getByRole('button', { name: '切換至深色模式' })).toBeVisible()
  await expect(page.getByRole('button', { name: '試用範例' })).toBeVisible()
  await expect(page.getByRole('button', { name: '開始轉譜' })).toHaveCount(0)
  await page.getByLabel('音訊檔', { exact: true }).setInputFiles('public/examples/greensleeves.wav')
  await expect(page.getByRole('button', { name: '開始轉譜' })).toBeVisible()
})
