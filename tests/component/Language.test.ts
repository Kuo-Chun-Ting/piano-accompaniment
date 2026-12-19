// @vitest-environment nuxt
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import { expect, test, vi } from 'vitest'
import { chooseFile, mock_fetch, storeScore, trackJob } from '../fixtures/audioWorkspace'
import StudioPage from '../../pages/index.vue'

test('test_StudioPage_when_language_changes_then_preserves_file_error_and_follows_browser_unless_overridden', async () => {
  // Arrange
  const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh-CN', 'en'])
  const page = await mountSuspended(StudioPage)
  const trigger = page.get('button[aria-label="語言"]')
  await chooseFile(page, 'song.mp3')
  expect(page.get('[role=alert]').text()).toContain('請選擇 WAV')
  // Act
  await trigger.trigger('click')
  await page.get('[role="menuitemradio"][lang="en"]').trigger('click')
  for (const language of ['en', 'zh-HK']) {
    languages.mockReturnValue([language])
    window.dispatchEvent(new Event('languagechange'))
    await flushPromises()
    expect(page.get('[role=alert]').text()).toBe('Choose a WAV file.')
  }
  // Assert
  await trigger.trigger('click')
  await page.get('[role="menuitemradio"][lang="zh-TW"]').trigger('click')
  expect(page.get('[role=alert]').text()).toContain('請選擇 WAV')
  languages.mockReturnValue(['en'])
  window.dispatchEvent(new Event('languagechange'))
  await flushPromises()
  expect(page.get('[role=alert]').text()).toBe('Choose a WAV file.')
  page.unmount()
})

test('test_languageMenu_when_opened_then_identifies_current_language_and_dismisses_without_changing', async () => {
  // Arrange
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en'])
  const page = await mountSuspended(StudioPage)
  const trigger = page.get('button[aria-label="Language"]')
  // Act
  await trigger.trigger('click')
  const selected = page.get('[role="menuitemradio"][aria-checked="true"]')
  // Assert
  expect(selected.text()).toBe('English')
  expect(page.get('[role="menuitemradio"][aria-checked="false"]').text()).toBe('繁體中文')
  await selected.trigger('keydown', { key: 'Escape' })
  expect(trigger.attributes('aria-expanded')).toBe('false')
  expect(page.find('[role="menu"]').exists()).toBe(false)
  page.unmount()
})

test('test_StudioPage_when_reloading_failed_job_then_translates_reason_without_contacting_server', async () => {
  // Arrange
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['zh'])
  trackJob('timeout')
  mock_fetch.mockResolvedValue({ id: 'timeout', status: 'failed', stage: 'starting',
    errorCode: 'TRANSCRIPTION_TIMEOUT' })
  const initial = await mountSuspended(StudioPage)
  await flushPromises()
  initial.unmount()
  // Act
  const page = await mountSuspended(StudioPage)
  await flushPromises()
  // Assert
  expect(page.get('[role=alert]').text()).toContain('30 分鐘')
  expect(mock_fetch).toHaveBeenCalledOnce()
  page.unmount()
})

test('test_StudioPage_when_locale_changes_then_updates_open_transfer_without_changing_titles', async () => {
  // Arrange
  const languages = vi.spyOn(navigator, 'languages', 'get').mockReturnValue(['en'])
  await storeScore('one', '楓')
  await storeScore('two', 'Nocturne')
  const page = await mountSuspended(StudioPage)
  await flushPromises()
  await page.get('[title="Export all scores"]').trigger('click')
  expect(page.get('#transfer-title').text()).toBe('Export all 2 scores?')
  // Act
  languages.mockReturnValue(['zh-TW'])
  window.dispatchEvent(new Event('languagechange'))
  await flushPromises()
  // Assert
  expect(page.get('#transfer-title').text()).toBe('要匯出全部 2 份樂譜嗎？')
  expect(page.get('.transfer-dialog .primary').text()).toBe('匯出')
  expect(page.find('[aria-label="重新命名「Nocturne」"]').exists()).toBe(true)
  expect(page.get('.meta').text()).toBe('剛剛')
  page.unmount()
})
