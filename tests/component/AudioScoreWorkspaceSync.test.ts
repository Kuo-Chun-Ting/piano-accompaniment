// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { chooseFile, mock_fetch, mountAudio, store, storeScore, trackedId, trackJob } from '../fixtures/audioWorkspace'
import { createExampleId } from '../../shared/score-library/scoreExamples'

async function notifyTracking(): Promise<void> {
  window.dispatchEvent(new StorageEvent('storage', { key: 'audio-score-job' }))
  await flushPromises()
}

test('test_AudioScoreWorkspace_when_peer_starts_then_shows_wait_and_upload_without_waking_server', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const attempt = { attempt: 'pending', fileName: 'other.wav' }
  // Act
  localStorage.setItem('audio-score-job', JSON.stringify({ ...attempt, stage: 'starting' }))
  await notifyTracking()
  const starting = wrapper.get('.transcription-tile').text()
  const locked = wrapper.get('.new-score').attributes('disabled')
  localStorage.setItem('audio-score-job', JSON.stringify({ ...attempt, stage: 'uploading' }))
  await notifyTracking()
  // Assert
  expect(starting).toContain('Starting transcription service')
  expect(locked).toBeDefined()
  expect(wrapper.get('.transcription-tile').text()).toContain('Uploading audio')
  expect(wrapper.get('.new-score').attributes('disabled')).toBeDefined()
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_peer_abandons_upload_then_restores_file_picker', async () => {
  // Arrange
  const wrapper = await mountAudio()
  localStorage.setItem('audio-score-job', JSON.stringify({ attempt: 'pending', fileName: 'other.wav', stage: 'uploading' }))
  await notifyTracking()
  // Act
  localStorage.removeItem('audio-score-job')
  await notifyTracking()
  // Assert
  expect(wrapper.find('.transcription-tile').exists()).toBe(false)
  expect(wrapper.get('.file-picker input').attributes('disabled')).toBeUndefined()
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_peer_transcribes_then_keeps_unsubmitted_selection_separate', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'mine.wav')
  mock_fetch.mockResolvedValue({ id: 'remote', title: 'Other', status: 'running', stage: 'separate-piano' })
  // Act
  trackJob('remote')
  await notifyTracking()
  const selected = wrapper.get('.file-info').text()
  const progress = wrapper.get('[role=status]').text()
  const locked = wrapper.get('[data-test=start-transcription]').attributes('disabled')
  await storeScore('remote')
  localStorage.removeItem('audio-score-job')
  await notifyTracking()
  // Assert
  expect(selected).toContain('mine.wav')
  expect(progress).toContain('Other')
  expect(locked).toBeDefined()
  expect(wrapper.get('.file-info').text()).toContain('mine.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(mock_fetch).toHaveBeenCalledOnce()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_peer_job_fails_then_keeps_example_ready_to_open', async () => {
  // Arrange
  const wrapper = await mountAudio()
  mock_fetch.mockResolvedValueOnce(new Blob(['RIFF0000WAVEtest']))
  await wrapper.get('.try-example').trigger('click')
  await wrapper.get('#score-examples button').trigger('click')
  await flushPromises()

  // Act
  mock_fetch.mockResolvedValueOnce({ id: 'remote', title: 'Other', status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
  trackJob('remote')
  await notifyTracking()

  // Assert
  expect(wrapper.get('.filename').text()).toBe('Greensleeves.wav')
  expect(wrapper.get('[data-test=start-transcription]').text()).toBe('Open example score')
  expect(wrapper.get('.reselect-example').attributes('disabled')).toBeUndefined()
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual(['/examples/greensleeves.wav', '/api/audio-scores/remote'])
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_peer_switches_jobs_then_ignores_late_status_and_polls_new_job_once', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const pending = Promise.withResolvers<unknown>()
  mock_fetch.mockReturnValueOnce(pending.promise).mockResolvedValue({ id: 'new', title: 'New', status: 'running', stage: 'transcribe-midi' })
  trackJob('old')
  await notifyTracking()
  // Act
  trackJob('new')
  await notifyTracking()
  window.dispatchEvent(new Event('pageshow'))
  await flushPromises()
  pending.resolve({ id: 'old', status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
  await flushPromises()
  // Assert
  expect(wrapper.get('.transcription-tile').text()).toContain('New')
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual(['/api/audio-scores/old', '/api/audio-scores/new'])
  expect(trackedId()).toBe('new')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_page_restored_after_peer_save_then_replaces_progress_with_score', async () => {
  // Arrange
  const wrapper = await mountAudio()
  mock_fetch.mockResolvedValue({ id: 'new', title: '楓', status: 'running', stage: 'separate-piano' })
  trackJob('new')
  await notifyTracking()
  await storeScore('new')
  localStorage.removeItem('audio-score-job')
  // Act
  window.dispatchEvent(new Event('pageshow'))
  await flushPromises()
  // Assert
  expect(wrapper.get('[data-test=score-tile]').text()).toContain('楓')
  expect(wrapper.find('.transcription-tile').exists()).toBe(false)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_tab_returns_after_peer_adds_example_then_refreshes_shelf_without_api', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const stub_visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
  document.dispatchEvent(new Event('visibilitychange'))
  await storeScore(createExampleId('unify'), 'Unify')
  // Act
  stub_visibility.mockReturnValue('visible')
  document.dispatchEvent(new Event('visibilitychange'))
  await flushPromises()
  // Assert
  expect(wrapper.get('[data-test=score-tile]').text()).toContain('Unify')
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_peer_detects_failure_first_then_submitter_can_retry_own_wav', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'mine.wav')
  const job = { id: 'mine', title: 'mine', stage: 'separate-piano', status: 'running' }
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue(job)
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  // Act
  mock_fetch.mockResolvedValue({ ...job, status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
  localStorage.removeItem('audio-score-job')
  await notifyTracking()
  // Assert
  expect(wrapper.get('[role=alert]').text()).toBe('Transcription failed. Please try again.')
  expect(wrapper.get('.file-info').text()).toContain('mine.wav')
  expect(wrapper.get('[data-test=start-transcription]').text()).toBe('Retry')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_shelf_is_memory_only_then_does_not_claim_other_tabs_job', async () => {
  // Arrange
  Object.defineProperty(store, 'persistent', { value: false })
  const wrapper = await mountAudio()
  // Act
  trackJob('other')
  await notifyTracking()
  // Assert
  expect(mock_fetch).not.toHaveBeenCalled()
  expect(trackedId()).toBe('other')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_final_lookup_overlaps_next_upload_then_ignores_old_failure', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'mine.wav')
  const job = { id: 'mine', title: 'mine', stage: 'separate-piano', status: 'running' }
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue(job)
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  const lookup = Promise.withResolvers<unknown>()
  mock_fetch.mockReturnValueOnce(lookup.promise)
  localStorage.removeItem('audio-score-job')
  await notifyTracking()
  // Act
  localStorage.setItem('audio-score-job', JSON.stringify({ attempt: 'new', fileName: 'new.wav', stage: 'uploading' }))
  await notifyTracking()
  lookup.resolve({ ...job, status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
  await flushPromises()
  // Assert
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  expect(wrapper.get('.transcription-tile').text()).toContain('Uploading audio')
  wrapper.unmount()
})
