// @vitest-environment nuxt
import { afterEach, expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import AppearanceToggle from '../../components/AppearanceToggle.vue'
import { APPEARANCE_STORAGE_KEY } from '../../shared/ui/appearance'

function stubSystem(dark: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: dark && query === '(prefers-color-scheme: dark)',
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }))
}

afterEach(() => {
  localStorage.clear()
  delete document.documentElement.dataset.theme
  vi.unstubAllGlobals()
})

test('test_AppearanceToggle_when_system_is_dark_and_nothing_stored_then_offers_light_mode', async () => {
  // Arrange
  stubSystem(true)

  // Act
  const wrapper = await mountSuspended(AppearanceToggle)

  // Assert
  const button = wrapper.get('button')
  expect(button.attributes('aria-label')).toBe('Switch to light mode')
  expect(button.attributes('title')).toBe('Switch to light mode')
  wrapper.unmount()
})

test('test_AppearanceToggle_when_system_is_light_and_clicked_then_switches_to_dark_and_remembers', async () => {
  // Arrange
  stubSystem(false)
  const wrapper = await mountSuspended(AppearanceToggle)

  // Act
  await wrapper.get('button').trigger('click')

  // Assert
  expect(document.documentElement.dataset.theme).toBe('dark')
  expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBe('dark')
  expect(wrapper.get('button').attributes('aria-label')).toBe('Switch to light mode')
  wrapper.unmount()
})

test('test_AppearanceToggle_when_dark_is_stored_on_light_system_and_clicked_then_follows_system_again', async () => {
  // Arrange
  stubSystem(false)
  localStorage.setItem(APPEARANCE_STORAGE_KEY, 'dark')
  document.documentElement.dataset.theme = 'dark'
  const wrapper = await mountSuspended(AppearanceToggle)
  expect(wrapper.get('button').attributes('aria-label')).toBe('Switch to light mode')

  // Act
  await wrapper.get('button').trigger('click')

  // Assert
  expect(document.documentElement.dataset.theme).toBeUndefined()
  expect(localStorage.getItem(APPEARANCE_STORAGE_KEY)).toBeNull()
  expect(wrapper.get('button').attributes('aria-label')).toBe('Switch to dark mode')
  wrapper.unmount()
})
