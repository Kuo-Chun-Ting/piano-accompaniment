import { expect, test } from '@playwright/test'

const bodyBackground = (page: import('@playwright/test').Page) =>
  page.evaluate(() => getComputedStyle(document.body).backgroundColor)

test('test_appearance_when_toggled_then_persists_without_flash_and_returns_to_system', async ({ page }) => {
  // Arrange
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('/')
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  expect(await bodyBackground(page)).toBe('rgb(242, 242, 247)')

  // Act: switch to dark.
  await page.getByRole('button', { name: 'Switch to dark mode' }).click()

  // Assert
  await expect.poll(() => bodyBackground(page)).toBe('rgb(0, 0, 0)')

  // Act: reload and read the background before hydration.
  await page.reload({ waitUntil: 'domcontentloaded' })

  // Assert
  expect(await bodyBackground(page)).toBe('rgb(0, 0, 0)')

  // Act: switch back to the system appearance.
  await page.waitForFunction(() => '__vue_app__' in (document.querySelector('#__nuxt') ?? {}))
  await page.getByRole('button', { name: 'Switch to light mode' }).click()

  // Assert
  await expect.poll(() => bodyBackground(page)).toBe('rgb(242, 242, 247)')
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBeUndefined()
  expect(await page.evaluate(() => localStorage.getItem('appearance'))).toBeNull()
})
