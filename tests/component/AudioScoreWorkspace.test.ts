// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { chooseFile, mock_fetch, mountAudio, store, storeScore, trackedId, trackJob } from '../fixtures/audioWorkspace'
import { createScoreDocument } from '../../shared/score-library/scoreDocument'
import { readNotice } from '../../shared/audio-transcription/trackedJob'
import { renderScoreThumbnail } from '../../shared/ui/scoreThumbnail'
import { buildAudioScoreFixture, buildAudioWavFixture, readPianoFlac } from '../fixtures/audioScore'

test('test_AudioScoreWorkspace_when_non_wav_selected_then_blocks_submit', async () => {
  // Arrange
  const wrapper = await mountAudio()
  // Act
  await chooseFile(wrapper, 'song.mp3')
  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain('WAV')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_empty_then_offers_sources_without_submit', async () => {
  // Arrange & Act
  const wrapper = await mountAudio()
  // Assert
  expect(wrapper.get('.drop-zone input[type=file]').attributes('aria-label')).toBe('Audio file')
  expect(wrapper.get('.drop-zone').text()).toContain('Choose an audio file')
  expect(wrapper.find('[aria-label="Remove file"]').exists()).toBe(false)
  expect(wrapper.get('.audio-import h2').text()).toBe('New score')
  expect(wrapper.get('.file-picker').text()).toContain('WAV · Max 60 seconds · 25 MB')
  expect(wrapper.get('.try-example').text()).toBe('Try an example')
  expect(wrapper.find('.audio-import .try-example').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('YouTube')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_file_selected_then_keeps_picker_separate_from_submit', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const row = wrapper.get('.drop-zone').element
  // Act
  await chooseFile(wrapper, '楓.wav')
  // Assert
  expect(wrapper.get('.drop-zone').element).toBe(row)
  expect(wrapper.get('.file-info').attributes('title')).toBe('Choose another WAV file')
  expect(wrapper.get('.file-info').text()).toContain('楓.wav')
  expect(wrapper.find('[aria-label="Remove file"]').exists()).toBe(true)
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(wrapper.get('[data-test=start-transcription]').text()).toBe('Transcribe')
  expect(wrapper.find('.try-example').exists()).toBe(false)
  expect(wrapper.text()).not.toContain('Choose another example')
  expect(wrapper.find('input[type=file]').exists()).toBe(true)
  expect(wrapper.get('.drop-zone').find('[data-test=start-transcription]').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [new File(['RIFF0000WAVEtest'], '安靜.wav')] } })
  await flushPromises()
  // Assert
  expect(wrapper.get('.file-info').text()).toContain('安靜.wav')
  expect(wrapper.get('.file-info').text()).not.toContain('楓.wav')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_wav_dropped_then_selects_file_without_starting_transcription', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const file = new File(['RIFF0000WAVEtest'], 'dropped.wav')
  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()
  // Assert
  expect(wrapper.get('.file-info').text()).toContain('dropped.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_file_removed_then_returns_to_empty_without_submitting', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, '楓.wav')
  // Act
  await wrapper.get('[aria-label="Remove file"]').trigger('click')
  // Assert
  expect(wrapper.get('.drop-zone').text()).toContain('Choose an audio file')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(wrapper.find('[aria-label="Remove file"]').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_drag_leaves_picker_then_clears_highlight', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await wrapper.get('.drop-zone').trigger('dragover')
  expect(wrapper.get('.drop-zone').classes()).toContain('dragging')
  // Act: the full-area input receives the leave event, not the outer border.
  await wrapper.get('input[accept*=wav]').trigger('dragleave', { relatedTarget: null })
  // Assert
  expect(wrapper.get('.drop-zone').classes()).not.toContain('dragging')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_busy_then_blocks_replacement_and_removal', async () => {
  // Arrange
  trackJob('job-1')
  mock_fetch.mockResolvedValue({ id: 'job-1', title: '楓', status: 'running', stage: 'separate-piano' })
  const wrapper = await mountAudio()
  await flushPromises()
  // Act
  await wrapper.get('.drop-zone').trigger('drop', {
    dataTransfer: { files: [new File(['RIFF0000WAVEtest'], 'replacement.wav')] },
  })
  // Assert
  expect(wrapper.get('input[accept*=wav]').attributes('disabled')).toBeDefined()
  expect(wrapper.find('[aria-label="Remove file"]').exists()).toBe(false)
  expect(wrapper.get('.file-info').text()).toContain('楓.wav')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_wav_exceeds_limit_then_rejects_before_connecting', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const file = new File([new Uint8Array(buildAudioWavFixture(61))], 'long.wav')

  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()

  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain('60 seconds')
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each(['before', 'during'])('test_AudioScoreWorkspace_when_busy_%s_upload_then_keeps_own_file_for_manual_retry', async phase => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, '楓.wav')
  const start = () => wrapper.get('[data-test=start-transcription]').trigger('click')
  const uploads = () => mock_fetch.mock.calls.filter(([, options]) => options.method === 'POST')
  if (phase === 'before') mock_fetch.mockResolvedValueOnce({ ready: true, busy: true })
  else mock_fetch.mockResolvedValueOnce({ ready: true }).mockRejectedValueOnce({ statusCode: 409, data: { message: 'private.wav' } })

  // Act & Assert
  await start()
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('one file at a time')
  expect(wrapper.text()).not.toContain('private.wav')
  expect(wrapper.get('.file-info').text()).toContain('楓.wav')
  const attempts = phase === 'before' ? 0 : 1
  expect(uploads()).toHaveLength(attempts)
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue({ id: 'new', title: '楓', status: 'running', stage: 'starting' })
  await start()
  await flushPromises()
  expect(uploads()).toHaveLength(attempts + 1)
  expect(uploads().at(-1)).toEqual(['/api/audio-scores', expect.objectContaining({
    headers: { 'Content-Type': 'audio/wav', 'X-Audio-Filename': encodeURIComponent('楓.wav') },
    body: expect.objectContaining({ name: '楓.wav' }),
  })])
  expect(trackedId()).toBe('new')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_existing_job_restored_then_displays_processing_and_can_cancel', async () => {
  // Arrange
  trackJob('job-1')
  mock_fetch.mockResolvedValue({ id: 'job-1', title: '楓', status: 'running', stage: 'separate-piano' })
  const wrapper = await mountAudio()
  await flushPromises()
  // Act
  const cancel = wrapper.get('.import-footer .secondary')
  await cancel.trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=status]').text()).toContain('Cancelling')
  expect(mock_fetch).toHaveBeenCalledWith('/api/audio-scores/job-1/cancel', expect.objectContaining({ method: 'POST' }))
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_restoring_pending_job_then_shows_processing_feedback', async () => {
  // Arrange
  trackJob('pending')
  mock_fetch.mockImplementation(() => new Promise(() => {}))
  // Act
  const wrapper = await mountAudio()
  // Assert
  expect(wrapper.get('[role=status]').text()).toContain('Preparing')
  expect(wrapper.get('.import-footer').findAll('button').some(button => button.text() === 'Cancel')).toBe(true)
  wrapper.unmount()
})

test.each(['failed', 'cancelled'])('test_AudioScoreWorkspace_when_%s_job_restored_without_file_then_offers_reselection', async (status) => {
  // Arrange
  trackJob('restored')
  mock_fetch.mockResolvedValue({ id: 'restored', title: '楓', status, stage: 'transcribe-midi' })
  const wrapper = await mountAudio()
  await flushPromises()
  const mock_openPicker = vi.spyOn(wrapper.get('input[accept*=wav]').element as HTMLInputElement, 'click').mockImplementation(() => {})
  // Act
  const action = wrapper.get('[data-test=start-transcription]')
  await action.trigger('click')
  // Assert
  expect(action.text()).toBe('Choose file again')
  expect(action.attributes('disabled')).toBeUndefined()
  expect(wrapper.text()).toContain('Select the WAV file again to continue.')
  expect(mock_openPicker).toHaveBeenCalledOnce()
  expect(mock_fetch).not.toHaveBeenCalledWith('/api/audio-scores', expect.anything())
  // Act & Assert: picking again returns to the normal ready state.
  await chooseFile(wrapper, '楓.wav')
  expect(wrapper.get('[data-test=start-transcription]').text()).toBe('Transcribe')
  expect(wrapper.text()).not.toContain('Select the WAV file again to continue.')
  mock_openPicker.mockRestore()
  wrapper.unmount()
})

test.each([
  ['uploading', 0, 'Uploading audio'],
  ['separate-piano', 1, 'Separating piano'],
  ['transcribe-midi', 2, 'Recognizing notes'],
  ['analyze-structure', 2, 'Recognizing notes'],
  ['export-midi-notes', 2, 'Recognizing notes'],
  ['export-pitch-energy', 2, 'Recognizing notes'],
  ['transcribe-lyrics', 3, 'Recognizing lyrics'],
  ['encode-piano', 4, 'Creating score'],
  ['build-score', 4, 'Creating score'],
])('test_AudioScoreWorkspace_when_stage_is_%s_then_shows_current_phase', async (stage, phase, label) => {
  // Arrange
  trackJob('progress')
  mock_fetch.mockResolvedValue({ id: 'progress', title: 'Song', status: 'running', stage })
  // Act
  const wrapper = await mountAudio()
  await flushPromises()
  // Assert
  const steps = wrapper.findAll('.phase-progress li')
  expect(steps).toHaveLength(5)
  expect(steps[phase].attributes('aria-current')).toBe('step')
  expect(wrapper.findAll('.phase-progress .complete')).toHaveLength(phase)
  expect(wrapper.get('[role=status]').text()).toContain(label)
  expect(wrapper.text()).not.toContain('%')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_upload_pending_then_shows_first_phase_and_keeps_preview', async () => {
  // Arrange
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockImplementation(() => new Promise(() => {}))
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  // Act
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=status]').text()).toBe('Uploading audio…')
  expect(wrapper.findAll('.phase-progress li')[0].attributes('aria-current')).toBe('step')
  expect(wrapper.findAll('.phase-progress .complete')).toHaveLength(0)
  expect(wrapper.findComponent({ name: 'AudioFilePreview' }).props('disabled')).toBe(false)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_cancel_accepted_but_worker_running_then_waits_for_terminal_status', async () => {
  // Arrange
  vi.useFakeTimers()
  const running = { id: 'stopping', title: 'Song', status: 'running', stage: 'transcribe-midi' }
  trackJob(running.id)
  mock_fetch.mockResolvedValueOnce(running).mockResolvedValueOnce(running)
    .mockResolvedValue({ ...running, status: 'cancelled' })
  const wrapper = await mountAudio()
  try {
    // Act
    const cancel = wrapper.get('.import-footer .secondary')
    await cancel.trigger('click')
    await flushPromises()
    const status = wrapper.get('[role=status]').text()
    const disabled = cancel.attributes('disabled')
    await vi.advanceTimersToNextTimerAsync()
    // Assert
    expect(status).toContain('Cancelling')
    expect(disabled).toBeDefined()
    expect(wrapper.find('[role=status]').exists()).toBe(false)
    expect(mock_fetch.mock.calls.map(([url, options]) => [options?.method ?? 'GET', url])).toEqual([
      ['GET', '/api/audio-scores/stopping'],
      ['POST', '/api/audio-scores/stopping/cancel'],
      ['GET', '/api/audio-scores/stopping'],
    ])
    expect(wrapper.find('[aria-label="Remove file"]').exists()).toBe(true)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_cancel_request_fails_then_reports_cancel_error_and_keeps_tracking', async () => {
  // Arrange
  trackJob('active')
  mock_fetch.mockResolvedValueOnce({ id: 'active', title: 'Song', status: 'running', stage: 'transcribe-midi' })
    .mockRejectedValueOnce(new Error('offline'))
  const wrapper = await mountAudio()
  // Act
  await wrapper.get('.import-footer .secondary').trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=alert]').text()).toBe('Could not cancel. Please retry.')
  expect(wrapper.get('.import-footer').text()).toContain('Reconnect')
  expect(trackedId()).toBe('active')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_invalid_replacement_dropped_then_preserves_selected_file', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, '楓.wav')
  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [new File(['bad'], 'bad.mp3')] } })
  // Assert
  expect(wrapper.get('.file-info').text()).toContain('楓.wav')
  expect(wrapper.get('[role=alert]').text()).toContain('WAV')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_transcribing_then_keeps_preview_enabled_and_cancel_acknowledged', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, '楓.wav')
  const cancellation = Promise.withResolvers<unknown>()
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockImplementation(url => {
    if (url.endsWith('/cancel')) return cancellation.promise
    return Promise.resolve({ id: 'job-1', title: '楓', status: 'running', stage: 'separate-piano' })
  })
  // Act
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  const previewDisabled = wrapper.findComponent({ name: 'AudioFilePreview' }).props('disabled')
  const cancel = wrapper.get('.import-footer .secondary')
  await cancel.trigger('click')
  const status = wrapper.get('[role=status]').text()
  const cancelDisabled = cancel.attributes('disabled')
  const advancing = wrapper.get('.phase-progress').classes().includes('advancing')
  cancellation.resolve({ id: 'job-1', title: '楓', status: 'cancelled', stage: 'separate-piano' })
  await flushPromises()
  // Assert
  expect(previewDisabled).toBe(false)
  expect(status).toContain('Cancelling')
  expect(cancelDisabled).toBeDefined()
  expect(advancing).toBe(false)
  expect(wrapper.find('[role=status]').exists()).toBe(false)
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_poll_connection_fails_then_keeps_active_job_recoverable', async () => {
  // Arrange
  trackJob('job-1')
  mock_fetch.mockRejectedValue(new Error('network disconnected'))
  const wrapper = await mountAudio()
  await flushPromises()
  // Assert
  expect(wrapper.text()).toContain('Reconnect')
  expect(wrapper.get('.phase-progress').classes()).not.toContain('advancing')
  expect(wrapper.get('.import-footer').text()).toContain('Cancel')
  expect(wrapper.text()).not.toContain('New Upload')
  expect(trackedId()).toBe('job-1')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_saved_job_no_longer_exists_then_allows_new_upload', async () => {
  // Arrange
  trackJob('missing')
  mock_fetch.mockRejectedValue({ statusCode: 404, data: { message: 'Job not found. Please upload again.' } })
  const wrapper = await mountAudio()
  await flushPromises()
  // Act
  await chooseFile(wrapper, 'new.wav')
  // Assert
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(trackedId()).toBeNull()
  wrapper.unmount()
})

test.each(['failed', 'cancelled'])('test_AudioScoreWorkspace_when_restored_job_is_%s_then_can_clear_and_choose_again', async status => {
  // Arrange
  trackJob('old-job')
  mock_fetch.mockResolvedValue({ id: 'old-job', title: 'Old song', status, stage: 'transcribe-midi' })
  const wrapper = await mountAudio()
  await flushPromises()
  // Act
  await wrapper.get('[aria-label="Remove file"]').trigger('click')
  await chooseFile(wrapper, 'new.wav')
  // Assert
  expect(wrapper.get('.file-info').text()).toContain('new.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  expect(trackedId()).toBeNull()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_url_names_stored_score_then_opens_it_without_server', async () => {
  // Arrange
  await storeScore()
  window.history.replaceState(null, '', '/?score=score-1')

  // Act
  const wrapper = await mountAudio()

  // Assert
  const result = wrapper.getComponent({ name: 'ArrangementGrid' })
  expect(result.props('data').title).toBe('楓')
  expect(result.props('data').referenceAudio.src).toBe('blob:audio')
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_job_succeeds_then_saves_score_with_audio_opens_it_and_deletes_server_job', async () => {
  // Arrange
  trackJob('job-1')
  const result = { ...buildAudioScoreFixture(), referenceAudio: { ...buildAudioScoreFixture().referenceAudio!, src: '/api/audio-scores/job-1/audio' } }
  mock_fetch.mockImplementation(async (url: string) => url.endsWith('/audio')
    ? new Blob(['wav'])
    : { id: 'job-1', title: 'Audio Fixture', status: 'succeeded', stage: 'build-score', result })

  // Act
  const wrapper = await mountAudio()

  // Assert
  expect((await store.get('job-1'))?.document.title).toBe('Audio Fixture')
  expect(await (await store.getAudio('job-1'))?.text()).toBe('wav')
  expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('data').referenceAudio.src).toBe('blob:audio')
  expect(new URL(window.location.href).searchParams.get('score')).toBe('job-1')
  expect(trackedId()).toBeNull()
  expect(mock_fetch).toHaveBeenLastCalledWith('/api/audio-scores/job-1', { method: 'DELETE' })
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_audio_download_fails_then_keeps_server_job_and_saves_nothing', async () => {
  // Arrange
  trackJob('job-1')
  const result = { ...buildAudioScoreFixture(), referenceAudio: { ...buildAudioScoreFixture().referenceAudio!, src: '/api/audio-scores/job-1/audio' } }
  mock_fetch.mockImplementation(async (url: string) => {
    if (url.endsWith('/audio')) throw new Error('offline')
    return { id: 'job-1', title: 'Audio Fixture', status: 'succeeded', stage: 'build-score', result }
  })

  // Act
  const wrapper = await mountAudio()

  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain('download the piano audio')
  expect(await store.list()).toEqual([])
  expect(trackedId()).toBe('job-1')
  expect(mock_fetch).not.toHaveBeenCalledWith(expect.anything(), { method: 'DELETE' })
  mock_fetch.mockResolvedValueOnce(new Blob(['flac']))
  await wrapper.get('[data-test=retry-save]').trigger('click')
  await flushPromises()
  expect(await store.get('job-1')).not.toBeNull()
  expect(mock_fetch.mock.calls.filter(([url]) => url === '/api/audio-scores')).toHaveLength(0)
  wrapper.unmount()
})

function uploadDialog(wrapper: Awaited<ReturnType<typeof mountAudio>>) {
  return wrapper.get('dialog.upload-dialog').element as HTMLDialogElement
}

async function restoreRunningJob(storedScores = 1) {
  if (storedScores) await storeScore()
  trackJob('job-1')
  mock_fetch.mockResolvedValue({ id: 'job-1', title: 'song', status: 'running', stage: 'transcribe-midi' })
}

test('test_AudioScoreWorkspace_when_file_chosen_from_new_score_then_opens_upload_dialog_over_shelf', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()

  // Act
  await wrapper.get('.new-score').trigger('click')
  expect(uploadDialog(wrapper).open).toBe(true)
  expect(wrapper.get('dialog .try-example').text()).toBe('Try an example')
  expect(wrapper.find('.audio-import .try-example').exists()).toBe(false)
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  await chooseFile(wrapper, 'song.wav')

  // Assert
  expect(wrapper.findAll('[data-test=score-tile]')).toHaveLength(1)
  expect(uploadDialog(wrapper).open).toBe(true)
  expect(wrapper.get('.drop-zone').text()).toContain('song.wav')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_upload_dialog_closed_before_transcribing_then_discards_file', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')

  // Act
  await wrapper.get('[aria-label=Close]').trigger('click')

  // Assert
  expect(uploadDialog(wrapper).open).toBe(false)
  expect(wrapper.findComponent({ name: 'AudioFilePreview' }).exists()).toBe(false)
  expect(wrapper.find('.transcription-tile').exists()).toBe(false)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_transcribing_dialog_minimized_then_shows_card_that_reopens_it', async () => {
  // Arrange
  await restoreRunningJob()
  const wrapper = await mountAudio()

  // Act
  await wrapper.get('[aria-label=Close]').trigger('click')

  // Assert
  expect(uploadDialog(wrapper).open).toBe(false)
  expect(wrapper.find('.drop-zone').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalledWith(expect.anything(), { method: 'DELETE' })
  expect(wrapper.get('.transcription-tile').text()).toContain('song')
  await wrapper.get('.transcription-tile button').trigger('click')
  expect(uploadDialog(wrapper).open).toBe(true)
  expect(wrapper.get('[role=status]').text()).toBeTruthy()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_first_score_transcribing_then_full_page_card_minimizes_to_shelf_and_reopens', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, '楓.wav')
  const closeBeforeStart = wrapper.find('[aria-label=Close]').exists()
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValue({ id: 'job-1', title: '楓', status: 'running', stage: 'separate-piano' })
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  const shelfWhileOpen = wrapper.find('.score-shelf').exists()

  // Act
  await wrapper.get('[aria-label=Close]').trigger('click')

  // Assert
  expect(closeBeforeStart).toBe(false)
  expect(shelfWhileOpen).toBe(false)
  expect(wrapper.find('.drop-zone').exists()).toBe(false)
  expect(wrapper.get('.transcription-tile').text()).toContain('楓')
  expect(wrapper.get('.new-score').attributes('disabled')).toBeDefined()
  await wrapper.get('.transcription-tile button').trigger('click')
  expect(wrapper.find('.score-shelf').exists()).toBe(false)
  expect(wrapper.find('dialog.upload-dialog').exists()).toBe(false)
  expect(wrapper.get('[role=status]').text()).toBeTruthy()
  await wrapper.get('[aria-label=Close]').trigger('click')
  expect(wrapper.get('.transcription-tile').text()).toContain('楓')
  expect(wrapper.get('.new-score').text()).toBe('New Score')
  wrapper.unmount()
})

function succeededJob(id = 'job-1') {
  const fixture = buildAudioScoreFixture()
  const result = { ...fixture, title: 'song', referenceAudio: { ...fixture.referenceAudio!, src: `/api/audio-scores/${id}/audio` } }
  return { id, title: 'song', status: 'succeeded', stage: 'build-score', result }
}

test('test_AudioScoreWorkspace_when_reloaded_on_stored_score_while_tab_transcribes_another_then_keeps_both', async () => {
  // Arrange: the tab minimized job-1, opened score-1, then reloaded.
  vi.useFakeTimers()
  await storeScore()
  window.history.replaceState(null, '', '/?score=score-1')
  trackJob('job-1')
  mock_fetch.mockResolvedValue({ id: 'job-1', title: 'song', status: 'running', stage: 'transcribe-midi' })
  const wrapper = await mountAudio()
  try {
    mock_fetch.mockImplementation(async (url: string) => url.endsWith('/audio') ? new Blob(['wav']) : succeededJob())

    // Act
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()

    // Assert
    expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('data').title).toBe('楓')
    expect((await store.get('job-1'))?.document.title).toBe('song')
    expect(new URL(window.location.href).searchParams.get('score')).toBe('score-1')
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_job_succeeds_then_stays_locked_until_saved_and_opens_only_if_still_shown', async () => {
  // Arrange: the job succeeds while its dialog is open; the audio download is held.
  vi.useFakeTimers()
  await restoreRunningJob()
  const wrapper = await mountAudio()
  try {
    let finishDownload!: (audio: Blob) => void
    mock_fetch.mockImplementation((url: string) => url.endsWith('/audio')
      ? new Promise(resolve => { finishDownload = resolve })
      : Promise.resolve(succeededJob()))
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    const savingStatus = wrapper.get('[role=status]').text()
    const cancelShown = wrapper.get('.import-footer').findAll('button').some(button => button.text() === 'Cancel')

    // Act: minimize while saving, then let the download finish.
    await wrapper.get('[aria-label=Close]').trigger('click')
    const tileWhileSaving = wrapper.get('.transcription-tile').text()
    const newScoreLocked = wrapper.get('.new-score').attributes('disabled') !== undefined
    finishDownload(new Blob(['wav']))
    await flushPromises()

    // Assert
    expect(savingStatus).toBe('Saving…')
    expect(cancelShown).toBe(false)
    expect(tileWhileSaving).toContain('Saving…')
    expect(newScoreLocked).toBe(true)
    expect((await store.get('job-1'))?.document.title).toBe('song')
    expect(wrapper.findComponent({ name: 'ArrangementGrid' }).exists()).toBe(false)
    expect(wrapper.find('.transcription-tile').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_file_dropped_while_saving_then_keeps_finished_job', async () => {
  // Arrange: the job succeeded and its audio download is held.
  vi.useFakeTimers()
  await restoreRunningJob()
  const wrapper = await mountAudio()
  try {
    mock_fetch.mockImplementation((url: string) => url.endsWith('/audio') ? new Promise(() => {}) : Promise.resolve(succeededJob()))
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()

    // Act
    await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [new File(['RIFF0000WAVEtest'], 'other.wav')] } })

    // Assert
    expect(wrapper.get('[role=status]').text()).toBe('Saving…')
    expect(wrapper.get('.file-info').text()).toContain('song.wav')
    expect(trackedId()).toBe('job-1')
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_page_beside_full_page_card_clicked_then_keeps_file', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  const page = wrapper.get('.audio-import').element.parentElement!

  // Act
  page.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  await flushPromises()

  // Assert
  expect(wrapper.get('.file-info').text()).toContain('song.wav')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_upload_fails_after_minimizing_then_shows_failed_card_with_error', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  let rejectUpload!: (cause: unknown) => void
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockImplementation(() => new Promise((_, reject) => { rejectUpload = reject }))
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await wrapper.get('[aria-label=Close]').trigger('click')

  // Act
  rejectUpload({ statusCode: 409, data: { message: 'Another transcription is running. Please try later.' } })
  await flushPromises()

  const tile = wrapper.get('.transcription-tile').text()
  const locked = wrapper.get('.new-score').attributes('disabled')
  await wrapper.get('.transcription-tile button').trigger('click')
  // Assert
  expect(tile).toContain('Failed')
  expect(tile).toContain('song.wav')
  expect(locked).toBeUndefined()
  expect(wrapper.get('[role=alert]').text()).toContain('processing another file')
  wrapper.unmount()
})

test.each([1, 0])('test_AudioScoreWorkspace_when_minimized_job_succeeds_with_%i_stored_scores_then_saves_score_without_opening_it', async (storedScores) => {
  // Arrange
  vi.useFakeTimers()
  await restoreRunningJob(storedScores)
  const wrapper = await mountAudio()
  try {
    await wrapper.get('[aria-label=Close]').trigger('click')
    const result = { ...buildAudioScoreFixture(), title: 'song', referenceAudio: { ...buildAudioScoreFixture().referenceAudio!, src: '/api/audio-scores/job-1/audio' } }
    mock_fetch.mockImplementation(async (url: string) => url.endsWith('/audio')
      ? new Blob(['wav'])
      : { id: 'job-1', title: 'song', status: 'succeeded', stage: 'build-score', result })

    // Act
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()

    // Assert
    expect((await store.get('job-1'))?.document.title).toBe('song')
    expect(wrapper.findComponent({ name: 'ArrangementGrid' }).exists()).toBe(false)
    expect(wrapper.find('.transcription-tile').exists()).toBe(false)
    expect(wrapper.findAll('[data-test=score-tile]')).toHaveLength(storedScores + 1)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_job_finishes_while_page_hidden_then_draws_preview_once_shown', async () => {
  // Arrange: browsers pause the animation frames that score layout waits for while a page is hidden.
  vi.useFakeTimers()
  const mock_renderScoreThumbnail = vi.mocked(renderScoreThumbnail)
  await restoreRunningJob()
  const wrapper = await mountAudio()
  const setVisibility = (state: DocumentVisibilityState) => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  try {
    await wrapper.get('[aria-label=Close]').trigger('click')
    mock_renderScoreThumbnail.mockClear()
    setVisibility('hidden')
    const result = { ...buildAudioScoreFixture(), title: 'song' }
    delete result.referenceAudio
    mock_fetch.mockResolvedValue({ id: 'job-1', title: 'song', status: 'succeeded', stage: 'build-score', result })
    await vi.advanceTimersByTimeAsync(1000)
    await flushPromises()
    expect(mock_renderScoreThumbnail).not.toHaveBeenCalled()

    // Act
    setVisibility('visible')
    await flushPromises()

    // Assert
    expect(mock_renderScoreThumbnail).toHaveBeenCalledTimes(1)
    expect((await store.list()).find(score => score.id === 'job-1')?.thumbnail).toBeDefined()
  } finally {
    setVisibility('visible')
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_tile_opened_then_back_returns_to_shelf', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  await wrapper.get('[data-test=score-tile] .open').trigger('click')
  await flushPromises()
  const shownScore = wrapper.findComponent({ name: 'ArrangementGrid' }).exists()

  // Act
  await wrapper.get('.back').trigger('click')
  await flushPromises()

  // Assert
  expect(shownScore).toBe(true)
  expect(wrapper.findComponent({ name: 'ArrangementGrid' }).exists()).toBe(false)
  expect(wrapper.findAll('[data-test=score-tile]')).toHaveLength(1)
  expect(new URL(window.location.href).searchParams.get('score')).toBeNull()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_score_renamed_then_shelf_score_and_preview_use_new_title', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  vi.mocked(renderScoreThumbnail).mockClear()
  await wrapper.get('[aria-label="Rename 楓"]').trigger('click')
  await wrapper.get('.rename input').setValue('楓 (Live)')

  // Act
  await wrapper.get('.rename form').trigger('submit')
  await flushPromises()
  const tileTitle = wrapper.get('[data-test=score-tile] .title').text()
  await wrapper.get('[data-test=score-tile] .open').trigger('click')
  await flushPromises()

  // Assert
  expect(tileTitle).toBe('楓 (Live)')
  expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('data').title).toBe('楓 (Live)')
  expect(renderScoreThumbnail).toHaveBeenCalledWith(expect.objectContaining({ scoreTitle: '楓 (Live)' }))
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_score_deleted_then_returns_to_upload_card', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  await wrapper.get('[aria-label="Delete 楓"]').trigger('click')

  // Act
  await wrapper.get('[data-test=confirm-delete]').trigger('click')
  await flushPromises()

  // Assert
  expect(await store.list()).toEqual([])
  expect(wrapper.find('.score-shelf .grid').exists()).toBe(false)
  expect(wrapper.find('dialog.upload-dialog').exists()).toBe(false)
  expect(wrapper.text()).toContain('Choose an audio file')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_score_edited_then_saves_lyrics_draft_and_key', async () => {
  // Arrange
  await storeScore()
  window.history.replaceState(null, '', '/?score=score-1')
  const wrapper = await mountAudio()
  const result = wrapper.getComponent({ name: 'ArrangementGrid' })
  const lyrics = [[{ startBeat: 1, text: '陪你' }]]

  // Act
  result.vm.$emit('draftChange', { lyrics })
  result.vm.$emit('transpose', 2)
  await flushPromises()
  const draft = (await store.get('score-1'))!.document.draft
  await result.props('saveScore')({ lyrics, title: 'Revised title' })
  await wrapper.get('.back').trigger('click')
  await flushPromises()
  expect(wrapper.get('.tile .title').text()).toBe('Revised title')

  // Assert
  expect(draft).toEqual({ lyrics })
  expect((await store.get('score-1'))!.document).toMatchObject({ edits: { lyrics }, draft: null, revision: 1, view: { transposeOffset: 2 } })
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_score_saved_in_another_tab_then_save_reports_conflict', async () => {
  // Arrange
  await storeScore()
  window.history.replaceState(null, '', '/?score=score-1')
  const wrapper = await mountAudio()
  await store.save('score-1', { lyrics: [[]] }, 0)

  // Act & Assert
  await expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('saveScore')({ lyrics: [[]] }))
    .rejects.toMatchObject({ code: 'conflict' })
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_stored_score_has_draft_and_key_then_passes_them_to_score', async () => {
  // Arrange
  await storeScore()
  await store.saveDraft('score-1', { lyrics: [[{ startBeat: 1, text: '草稿' }]] }, 0)
  await store.saveView('score-1', { transposeOffset: -3 })
  window.history.replaceState(null, '', '/?score=score-1')

  // Act
  const wrapper = await mountAudio()

  // Assert
  const result = wrapper.getComponent({ name: 'ArrangementGrid' })
  expect(result.props('scoreDraft')).toEqual({ lyrics: [[{ startBeat: 1, text: '草稿' }]] })
  expect(result.props('transposeOffset')).toBe(-3)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_invalid_score_selected_or_dropped_then_can_retry_without_upload', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const file = new File([JSON.stringify(buildAudioScoreFixture())], 'score.json')
  // Act & Assert
  const input = wrapper.get('input[accept*=json]')
  Object.defineProperty(input.element, 'files', { value: [new File(['broken'], 'broken.json')] })
  await input.trigger('change')
  expect(wrapper.get('[aria-label=Import]').attributes('aria-busy')).toBe('true')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('Couldn’t import this file. Choose a file exported from the Score Shelf.')
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('Choose a file exported from the Score Shelf.')
  expect(wrapper.text()).not.toContain('JSON')
  expect(await store.list()).toEqual([])
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

function buildImportFile(): File {
  const source = buildAudioScoreFixture()
  source.referenceAudio!.src = 'data:audio/flac;base64,' + readPianoFlac().toString('base64')
  const data = { schemaVersion: 1, title: 'Copy', source, edits: {}, draft: null, view: { transposeOffset: 0 } }
  vi.stubGlobal('OfflineAudioContext', class { async decodeAudioData() { return { duration: 28 } } })
  return new File([JSON.stringify(data)], 'Copy.score.json')
}

test('test_AudioScoreWorkspace_when_import_finishes_during_previous_thumbnail_then_draws_both', async () => {
  // Arrange
  await storeScore()
  const first = Promise.withResolvers<Blob>()
  vi.mocked(renderScoreThumbnail).mockReturnValueOnce(first.promise)
  const wrapper = await mountAudio()

  // Act
  await wrapper.get('.score-shelf').trigger('drop', { dataTransfer: { files: [buildImportFile()] } })
  await flushPromises()
  await wrapper.get('.transfer-dialog .primary').trigger('click')
  await flushPromises()
  first.resolve(new Blob(['png']))
  await flushPromises()

  // Assert
  expect(wrapper.findAll('.sheet img')).toHaveLength(2)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_storage_is_full_then_keeps_shelf_and_accepts_same_file_again', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  const file = buildImportFile()
  const mock_create = vi.spyOn(store, 'createMany').mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  const drop = () => wrapper.get('.score-shelf').trigger('drop', { dataTransfer: { files: [file] } })
  // Act & Assert
  await drop()
  await flushPromises()
  expect(wrapper.get('.transfer-dialog h2').text()).toBe('Import “Copy”?')
  await wrapper.get('.transfer-dialog .cancel').trigger('click')
  expect(mock_create).not.toHaveBeenCalled()
  await drop()
  await flushPromises()
  await wrapper.get('.transfer-dialog .primary').trigger('click')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('Storage is full')
  expect(await store.list()).toHaveLength(1)
  await drop()
  await flushPromises()
  await wrapper.get('.transfer-dialog .primary').trigger('click')
  await flushPromises()
  expect(mock_create).toHaveBeenCalledTimes(2)
  expect(wrapper.findAll('.tile .title').map(tile => tile.text())).toEqual(['Copy', '楓'])
  expect(window.location.search).toBe('')
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each([null, 'job-1'])('test_AudioScoreWorkspace_when_bookmark_missing_then_only_restores_tracked_job_%s', async tracked => {
  // Arrange
  window.history.replaceState(null, '', '/?score=gone')
  if (tracked) trackJob(tracked)
  mock_fetch.mockResolvedValue({ id: tracked, title: 'song', status: 'running', stage: 'starting' })

  // Act
  const wrapper = await mountAudio()

  // Assert
  expect(window.location.search).toBe('')
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual(tracked ? ['/api/audio-scores/job-1'] : [])
  expect(trackedId()).toBe(tracked)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_starting_then_can_minimize_and_cancel_without_upload', async () => {
  // Arrange
  const pending = Promise.withResolvers<{ ready: boolean }>()
  mock_fetch.mockReturnValueOnce(pending.promise)
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')

  // Act & Assert
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  expect(mock_fetch).toHaveBeenCalledWith('/api/ready', expect.objectContaining({ retry: false }))
  expect(wrapper.get('[role=status]').text()).toBe('Starting transcription service…')
  expect(wrapper.find('.phase-progress').exists()).toBe(false)
  await wrapper.get('[aria-label=Close]').trigger('click')
  expect(wrapper.get('.transcription-tile').text()).toContain('Starting transcription service…')
  expect(wrapper.get('.new-score').attributes('disabled')).toBeDefined()
  expect(wrapper.get('input[accept*=json]').attributes('disabled')).toBeDefined()
  await wrapper.get('.transcription-tile button').trigger('click')
  await wrapper.get('.import-footer .secondary').trigger('click')
  expect(mock_fetch.mock.calls[0]![1].signal.aborted).toBe(true)
  pending.resolve({ ready: true })
  await flushPromises()
  expect(mock_fetch).toHaveBeenCalledOnce()
  expect(wrapper.get('.file-info').text()).toContain('song.wav')
  expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_startup_is_slow_then_shows_elapsed_time_and_hint_until_upload', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  const stub_ready = Promise.withResolvers<{ ready: boolean }>()
  mock_fetch.mockReturnValueOnce(stub_ready.promise).mockReturnValueOnce(new Promise(() => {}))
  vi.useFakeTimers()
  try {
    await chooseFile(wrapper, 'song.wav')
    await wrapper.get('[data-test=start-transcription]').trigger('click')

    // Act & Assert
    expect(wrapper.get('[role=timer]').text()).toBe('00:00')
    await vi.advanceTimersByTimeAsync(999)
    expect(wrapper.find('.wait-hint').exists()).toBe(false)
    await vi.advanceTimersByTimeAsync(1)
    expect(wrapper.get('[role=timer]').text()).toBe('00:01')
    expect(wrapper.get('.wait-hint').text()).toBe('The server may take about a minute to wake up. It sleeps when inactive to stay on Azure’s free tier.')
    await wrapper.get('[aria-label=Close]').trigger('click')
    await vi.advanceTimersByTimeAsync(64_000)
    await wrapper.get('.transcription-tile button').trigger('click')
    expect(wrapper.get('[role=timer]').text()).toBe('01:05')

    stub_ready.resolve({ ready: true })
    await flushPromises()
    expect(wrapper.get('[role=status]').text()).toContain('Uploading')
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    expect(wrapper.find('.wait-hint').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_wait_cancelled_then_restarts_clock_and_hides_hint_on_retry', async () => {
  // Arrange
  const wrapper = await mountAudio()
  mock_fetch.mockImplementation(() => new Promise(() => {}))
  vi.useFakeTimers()
  try {
    await chooseFile(wrapper, 'song.wav')
    const start = () => wrapper.get('[data-test=start-transcription]').trigger('click')

    // Act & Assert
    await start()
    await vi.advanceTimersByTimeAsync(1_000)
    expect(wrapper.text()).toContain('It sleeps when inactive to stay on Azure’s free tier.')
    await wrapper.get('.import-footer .secondary').trigger('click')
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    await start()
    expect(wrapper.get('[role=timer]').text()).toBe('00:00')
    expect(wrapper.find('.wait-hint').exists()).toBe(false)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_retry_starts_then_clears_failure_before_service_is_ready', async () => {
  // Arrange
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  const stub_ready = Promise.withResolvers<{ ready: boolean }>()
  const job = { id: 'old', title: 'song', stage: 'starting' }
  mock_fetch.mockResolvedValueOnce({ ready: true })
    .mockResolvedValueOnce({ ...job, status: 'running' })
    .mockResolvedValueOnce({ ...job, status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
    .mockReturnValueOnce(stub_ready.promise)
  const start = () => wrapper.get('[data-test=start-transcription]').trigger('click')
  await start()
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toBe('Transcription failed. Please try again.')

  // Act
  await start()
  await flushPromises()

  // Assert
  expect(wrapper.get('[role=status]').text()).toContain('Starting transcription service')
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  expect(readNotice()).toBeNull()
  expect(wrapper.get('.file-info').text()).toContain('song.wav')
  wrapper.unmount()
  stub_ready.resolve({ ready: true })
})

test('test_AudioScoreWorkspace_when_retry_cancelled_then_ignores_late_result_and_never_deletes_previous_job', async () => {
  // Arrange
  const pending = Promise.withResolvers<{ ready: boolean }>()
  const job = { id: 'old', title: 'song', status: 'running', stage: 'starting' }
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockResolvedValueOnce(job)
    .mockResolvedValueOnce({ ...job, status: 'failed', errorCode: 'TRANSCRIPTION_FAILED' })
    .mockReturnValueOnce(pending.promise).mockResolvedValueOnce({ ready: true })
    .mockResolvedValue({ ...job, id: 'new' })
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  const start = () => wrapper.get('[data-test=start-transcription]').trigger('click')
  await start()
  await flushPromises()

  // Act
  await start()
  await wrapper.get('.import-footer .secondary').trigger('click')
  await start()
  pending.resolve({ ready: true })
  await flushPromises()

  const activeId = trackedId()
  mock_fetch.mockResolvedValue({ ...job, id: 'new', status: 'cancelled' })
  await wrapper.get('.import-footer .secondary').trigger('click')
  await flushPromises()

  // Assert
  expect(activeId).toBe('new')
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/ready', '/api/audio-scores', '/api/audio-scores/old',
    '/api/ready', '/api/ready', '/api/audio-scores', '/api/audio-scores/new', '/api/audio-scores/new/cancel',
  ])
  const uploads = mock_fetch.mock.calls.filter(([url]) => url === '/api/audio-scores')
  expect(uploads[1]![1].body).toBe(uploads[0]![1].body)
  expect(mock_fetch).toHaveBeenCalledWith('/api/audio-scores/new/cancel', expect.objectContaining({ method: 'POST' }))
  expect(trackedId()).toBeNull()
  wrapper.unmount()
})

test.each(['invalid', 'offline', 'timeout'])('test_AudioScoreWorkspace_when_ready_%s_then_keeps_file_for_manual_retry', async failure => {
  // Arrange
  vi.useFakeTimers()
  const wrapper = await mountAudio()
  try {
    await chooseFile(wrapper, 'song.wav')
    if (failure === 'offline') mock_fetch.mockRejectedValue(new Error('offline'))
    if (failure === 'invalid') mock_fetch.mockResolvedValue({ ready: 'true' })
    if (failure === 'timeout') mock_fetch.mockImplementation((_url, { signal }) =>
      new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason))))

    // Act
    await wrapper.get('[data-test=start-transcription]').trigger('click')
    await vi.advanceTimersByTimeAsync(210_000)
    await flushPromises()

    // Assert
    expect(mock_fetch).toHaveBeenCalledOnce()
    expect(wrapper.get('[role=alert]').text()).toBe("Couldn't connect to the transcription service. Please try again.")
    expect(wrapper.find('[role=timer]').exists()).toBe(false)
    expect(wrapper.find('.wait-hint').exists()).toBe(false)
    expect(wrapper.get('.file-info').text()).toContain('song.wav')
    expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_AudioScoreWorkspace_when_unmounted_while_waiting_then_aborts_before_upload', async () => {
  // Arrange
  const pending = Promise.withResolvers<{ ready: boolean }>()
  mock_fetch.mockReturnValueOnce(pending.promise)
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  await wrapper.get('[data-test=start-transcription]').trigger('click')

  // Act
  wrapper.unmount()
  pending.resolve({ ready: true })
  await flushPromises()

  // Assert
  expect(mock_fetch).toHaveBeenCalledOnce()
  expect(mock_fetch.mock.calls[0]![0]).toBe('/api/ready')
  expect(mock_fetch.mock.calls[0]![1].signal.aborted).toBe(true)
})

test.each(['expired', 'saved', 'invalid'])('test_AudioScoreWorkspace_when_tracking_is_%s_then_skips_api', async state => {
  // Arrange
  if (state === 'saved') await storeScore('job-1')
  trackJob('job-1', Date.now() - (state === 'expired' ? 90 * 60_000 : 0))
  if (state === 'invalid') localStorage.setItem('audio-score-job', 'broken')
  // Act
  const wrapper = await mountAudio()
  // Assert
  expect(mock_fetch).not.toHaveBeenCalled()
  expect(localStorage.getItem('audio-score-job')).toBeNull()
  wrapper.unmount()
})

test.each(['poll', 'audio', 'disconnect'])('test_AudioScoreWorkspace_when_another_tab_saves_during_%s_then_recovers_local_score_without_clearing_new_job', async phase => {
  // Arrange
  trackJob('job-1')
  const pending = Promise.withResolvers<never>()
  if (phase !== 'poll') mock_fetch.mockResolvedValueOnce(succeededJob())
  mock_fetch.mockReturnValueOnce(pending.promise)
  const wrapper = await mountAudio()
  // Act
  await storeScore('job-1')
  trackJob('new')
  pending.reject(phase === 'disconnect' ? new Error('disconnected') : { statusCode: 404 })
  await flushPromises()
  // Assert
  expect(wrapper.find('[role=alert]').exists()).toBe(false)
  expect(wrapper.text()).toContain('楓')
  expect(trackedId()).toBe('new')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_save_fails_then_retries_storage_without_transcribing_again', async () => {
  // Arrange
  trackJob('job-1')
  vi.spyOn(store, 'create').mockRejectedValueOnce(new DOMException('Full', 'QuotaExceededError'))
  mock_fetch.mockResolvedValueOnce(succeededJob()).mockResolvedValue(new Blob(['audio']))
  const wrapper = await mountAudio()
  expect(wrapper.get('[role=alert]').text()).toContain('Storage is full')
  expect(trackedId()).toBe('job-1')
  // Act
  await wrapper.get('[data-test=retry-save]').trigger('click')
  await flushPromises()
  // Assert
  expect(await store.get('job-1')).not.toBeNull()
  expect(trackedId()).toBeNull()
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual([
    '/api/audio-scores/job-1', '/api/audio-scores/job-1/audio', '/api/audio-scores/job-1',
  ])
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_upload_response_lost_then_does_not_guess_busy_or_resubmit', async () => {
  // Arrange
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockRejectedValue(new Error('offline'))
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  // Act
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain('confirm')
  expect(mock_fetch).toHaveBeenCalledTimes(2)
  expect(wrapper.get('.file-info').text()).toContain('song.wav')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_size_boundary_then_rejects_only_over_25_decimal_MB_without_connecting', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const choose = async (size: number) => {
    const file = new File(['RIFF0000WAVEtest'], 'short.wav')
    Object.defineProperty(file, 'size', { value: size })
    await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
    await flushPromises()
  }
  // Act & Assert
  await choose(25_000_001)
  expect(wrapper.get('[role=alert]').text()).toContain('25 MB')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  for (const size of [24_999_999, 25_000_000]) {
    await choose(size)
    expect(wrapper.find('[role=alert]').exists()).toBe(false)
    expect(wrapper.get('[data-test=start-transcription]').attributes('disabled')).toBeUndefined()
  }
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each(['failed', 'cancelled'])('test_AudioScoreWorkspace_when_job_is_%s_then_reload_shows_reselection_without_waking_server', async status => {
  // Arrange
  trackJob('ended')
  mock_fetch.mockResolvedValue({ id: 'ended', title: '楓', status, stage: 'starting' })
  const wrapper = await mountAudio()
  wrapper.unmount()
  // Act
  const reloaded = await mountAudio()
  // Assert
  expect(reloaded.get('[data-test=start-transcription]').text()).toBe('Choose file again')
  expect(mock_fetch).toHaveBeenCalledOnce()
  expect(trackedId()).toBeNull()
  reloaded.unmount()
})

test('test_AudioScoreWorkspace_when_invalid_file_named_wav_then_rejects_before_contacting_server', async () => {
  // Arrange
  const wrapper = await mountAudio()
  const file = new File(['this is not a WAV file'], 'broken.wav')
  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain('valid WAV')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(mock_fetch).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each([
  [{ statusCode: 400, data: { data: { code: 'WAV_TOO_LONG' } } }, '60 seconds'],
  [{ statusCode: 413 }, '25 MB'],
] as const)('test_AudioScoreWorkspace_when_api_rejects_upload_%o_then_explains_limit', async (failure, limit) => {
  // Arrange
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockRejectedValueOnce(failure)
  const wrapper = await mountAudio()
  await chooseFile(wrapper, 'song.wav')
  // Act
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  // Assert
  expect(wrapper.get('[role=alert]').text()).toContain(limit)
  expect(trackedId()).toBeNull()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_example_reselected_then_previews_new_choice_until_removed', async () => {
  // Arrange
  mock_fetch.mockResolvedValue(new Blob(['RIFF0000WAVEtest']))
  const wrapper = await mountAudio()

  // Act
  await wrapper.get('.try-example').trigger('click')

  // Assert
  expect(wrapper.get('.audio-import h2').text()).toBe('Try an example')
  expect(wrapper.find('.try-example').exists()).toBe(false)
  expect(wrapper.find('.file-picker').exists()).toBe(false)
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(wrapper.get('a[href="/examples/credits.html"]').text()).toBe('Recording credits')
  const rows = wrapper.findAll('#score-examples button')
  expect(rows.map(row => row.text())).toEqual(['Piano melody 00:34', 'Piano with chords 00:44', 'Vocals with band 00:47'])
  expect(mock_fetch).not.toHaveBeenCalled()

  // Act & Assert
  await rows[0]!.trigger('click')
  await flushPromises()
  expect(wrapper.get('.filename').text()).toBe('Greensleeves.wav')
  expect(wrapper.get('[data-test=start-transcription]').text()).toBe('Open example score')
  expect(wrapper.get('.reselect-example').text()).toBe('Choose another example')
  await wrapper.get('.reselect-example').trigger('click')
  expect(wrapper.find('.filename').exists()).toBe(false)
  await wrapper.findAll('#score-examples button')[2]!.trigger('click')
  await flushPromises()
  expect(wrapper.get('.filename').text()).toBe('Unify.wav')
  await wrapper.get('[aria-label="Remove file"]').trigger('click')
  expect(wrapper.get('.try-example').text()).toBe('Try an example')
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual(['/examples/greensleeves.wav', '/examples/unify.wav'])
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_back_during_example_download_then_ignores_late_response', async () => {
  // Arrange
  const pending = Promise.withResolvers<Blob>()
  mock_fetch.mockReturnValueOnce(pending.promise)
  await storeScore()
  const wrapper = await mountAudio()
  await wrapper.get('.new-score').trigger('click')
  await wrapper.get('.try-example').trigger('click')
  await wrapper.get('#score-examples button').trigger('click')
  const signal = mock_fetch.mock.calls[0]![1].signal as AbortSignal

  // Act
  await wrapper.get('.examples header button').trigger('click')
  pending.resolve(new Blob(['RIFF0000WAVEtest']))
  await flushPromises()

  // Assert
  expect(signal.aborted).toBe(true)
  expect(uploadDialog(wrapper).open).toBe(true)
  expect(wrapper.get('dialog .try-example').text()).toBe('Try an example')
  expect(wrapper.find('.filename').exists()).toBe(false)
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_example_load_fails_then_retries_locally_and_never_uploads', async () => {
  // Arrange
  const wrapper = await mountAudio()
  mock_fetch.mockRejectedValue(new Error('Offline'))

  // Act
  await wrapper.get('.try-example').trigger('click')
  const row = wrapper.get('#score-examples button')
  await row.trigger('click')
  await flushPromises()

  // Assert
  expect(wrapper.get('#score-examples [role=alert]').text()).toContain('Try again')
  const attempts = mock_fetch.mock.calls.length
  await row.trigger('click')
  await flushPromises()
  expect(mock_fetch.mock.calls.length).toBeGreaterThan(attempts)
  expect(mock_fetch.mock.calls.every(([url]) => url.startsWith('/examples/'))).toBe(true)
  expect(wrapper.find('[data-test=start-transcription]').exists()).toBe(false)
  expect(trackedId()).toBeNull()
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_user_file_replaces_pending_example_then_only_user_file_is_submitted', async () => {
  // Arrange
  const pending = Promise.withResolvers<Blob>()
  mock_fetch.mockReturnValue(pending.promise)
  const wrapper = await mountAudio()
  await wrapper.get('.try-example').trigger('click')
  await wrapper.get('#score-examples button').trigger('click')
  const signal = mock_fetch.mock.calls[0]![1].signal as AbortSignal

  // Act
  const file = new File(['RIFF0000WAVEtest'], 'mine.wav')
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()
  pending.resolve(new Blob(['RIFF0000WAVEtest']))
  await flushPromises()
  mock_fetch.mockResolvedValueOnce({ ready: true }).mockRejectedValueOnce({ statusCode: 409 })
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()

  // Assert
  expect(signal.aborted).toBe(true)
  expect(wrapper.get('.filename').text()).toBe('mine.wav')
  expect(mock_fetch).toHaveBeenCalledWith('/api/audio-scores', expect.objectContaining({ body: expect.objectContaining({ name: 'mine.wav' }) }))
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_example_has_draft_then_reopens_local_changes_without_fetching_score', async () => {
  // Arrange
  await storeScore('example-greensleeves', 'Custom title')
  await store.saveDraft('example-greensleeves', { tempo: 88 }, 0)
  const wrapper = await mountAudio()
  mock_fetch.mockResolvedValueOnce(new Blob(['RIFF0000WAVEtest']))

  // Act
  await wrapper.get('.new-score').trigger('click')
  await wrapper.get('.try-example').trigger('click')
  await wrapper.get('#score-examples button').trigger('click')
  await flushPromises()
  await wrapper.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()

  // Assert
  expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('scoreDraft')).toEqual({ tempo: 88 })
  expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('data').title).toBe('Custom title')
  expect(wrapper.get('footer a[href="/examples/credits.html"]').text()).toBe('Recording credits')
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual(['/examples/greensleeves.wav'])
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_invalid_score_dropped_in_new_score_dialog_then_shows_shelf_error', async () => {
  // Arrange
  await storeScore()
  const wrapper = await mountAudio()
  await wrapper.get('.new-score').trigger('click')
  const file = new File(['broken'], 'broken.json')

  // Act
  await wrapper.get('.drop-zone').trigger('drop', { dataTransfer: { files: [file] } })
  await flushPromises()

  // Assert
  expect(uploadDialog(wrapper).open).toBe(false)
  expect(wrapper.get('.score-shelf [role=alert]').text()).toContain('Couldn’t import')
  wrapper.unmount()
})

test('test_AudioScoreWorkspace_when_example_score_missing_then_retries_and_fetches_again_after_deletion', async () => {
  // Arrange
  const preview = new Blob(['RIFF0000WAVEtest'])
  const score = buildImportFile()
  mock_fetch.mockResolvedValueOnce(preview).mockRejectedValueOnce({ statusCode: 404 })
    .mockResolvedValueOnce(score).mockResolvedValueOnce(preview).mockResolvedValueOnce(score)
  async function selectExample() {
    const wrapper = await mountAudio()
    await wrapper.get('.try-example').trigger('click')
    await wrapper.get('#score-examples button').trigger('click')
    await flushPromises()
    return wrapper
  }

  // Act & Assert
  const first = await selectExample()
  await first.get('[data-test=start-transcription]').trigger('click')
  await flushPromises()
  expect(first.get('[role=alert]').text()).toContain('Could not open this example')
  await first.get('[data-test=start-transcription]').trigger('click')
  await vi.waitFor(() => expect(first.find('.result-stub').exists()).toBe(true))
  first.unmount()
  await store.remove('example-greensleeves')
  window.history.replaceState(null, '', '/')
  const second = await selectExample()
  await second.get('[data-test=start-transcription]').trigger('click')
  await vi.waitFor(() => expect(second.find('.result-stub').exists()).toBe(true))
  const json = '/examples/greensleeves.score.json'
  expect(mock_fetch.mock.calls.map(([url]) => url)).toEqual([
    '/examples/greensleeves.wav', json, json, '/examples/greensleeves.wav', json,
  ])
  second.unmount()
})

test('test_AudioScoreWorkspace_when_legacy_wav_opened_then_provides_original_and_explains_blocked_export', async () => {
  // Arrange
  const document = createScoreDocument({ id: 'old', title: 'Old', now: new Date() })
  const source = buildAudioScoreFixture()
  source.referenceAudio!.src = 'piano.wav'
  const audio = new Blob([new Uint8Array(buildAudioWavFixture(1))], { type: 'audio/wav' })
  await store.create({ document, source, audio })
  const mock_download = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
  const wrapper = await mountAudio()

  // Act & Assert
  wrapper.getComponent({ name: 'ScoreShelf' }).vm.$emit('exportCard', 'old', 'score')
  await flushPromises()
  expect(wrapper.get('[role=alert]').text()).toContain('Transcribe again to export')
  expect(mock_download).not.toHaveBeenCalled()
  await wrapper.get('.tile .open').trigger('click')
  await flushPromises()
  expect(URL.createObjectURL).toHaveBeenCalledWith(audio)
  expect(wrapper.getComponent({ name: 'ArrangementGrid' }).props('data').referenceAudio.src).toBe('blob:audio')
  wrapper.unmount()
})
