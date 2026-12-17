// @vitest-environment happy-dom
import { afterEach, expect, onTestFinished, test, vi } from 'vitest'
import { readTracking, submitTracked, subscribeTracking } from '../../../shared/audio-transcription/trackedJob'

afterEach(() => {
  vi.unstubAllGlobals()
  localStorage.clear()
  vi.restoreAllMocks()
})

test('test_submitTracked_when_two_tabs_submit_then_only_lock_holder_can_upload', async () => {
  // Arrange
  let held = false
  const stub_request = async (_: string, options: LockOptions, run: LockGrantedCallback<boolean>): Promise<boolean> => {
    if (held && options.ifAvailable) return run(null)
    held = true
    try { return await run({ name: 'upload', mode: 'exclusive' }) } finally { held = false }
  }
  vi.stubGlobal('navigator', { locks: { request: stub_request } })
  const pending = Promise.withResolvers<void>()
  const mock_secondUpload = vi.fn()
  // Act
  const first = submitTracked('a.wav', async (uploading, accept) => {
    uploading()
    await pending.promise
    accept('first')
  })
  const temporary = readTracking()
  await submitTracked('b.wav', mock_secondUpload)
  pending.resolve()
  await first
  await submitTracked('b.wav', mock_secondUpload)
  // Assert
  expect(temporary).toMatchObject({ fileName: 'a.wav', stage: 'uploading' })
  expect(mock_secondUpload).not.toHaveBeenCalled()
  expect(readTracking()).toMatchObject({ id: 'first' })
})

test.each([true, false])('test_subscribeTracking_when_submitter_closes_with_acceptance_%s_then_only_removes_abandoned_attempt', async accepted => {
  // Arrange
  const release = Promise.withResolvers<void>()
  const stub_request = async (_: string, run: () => void): Promise<void> => {
    await release.promise
    run()
  }
  vi.stubGlobal('navigator', { locks: { request: stub_request } })
  localStorage.setItem('audio-score-job', JSON.stringify({ attempt: 'a', stage: 'starting', fileName: 'a.wav' }))
  const mock_changed = vi.fn()
  const unsubscribe = subscribeTracking(mock_changed)
  onTestFinished(unsubscribe)
  const initialNotifications = mock_changed.mock.calls.length
  // Act
  if (accepted) localStorage.setItem('audio-score-job', JSON.stringify({ id: 'first', acceptedAt: Date.now() }))
  release.resolve()
  // Assert
  expect(initialNotifications).toBe(0)
  await vi.waitFor(() => expect(mock_changed).toHaveBeenCalledOnce())
  expect(readTracking()).toEqual(accepted ? expect.objectContaining({ id: 'first' }) : null)
})

test('test_submitTracked_when_storage_blocked_then_still_submits_in_current_tab', async () => {
  // Arrange
  vi.stubGlobal('localStorage', { getItem: () => null, setItem() { throw new Error('blocked') } })
  const mock_send = vi.fn(async (uploading: () => void, accept: (id: string) => void) => {
    uploading()
    accept('first')
  })
  // Act
  await submitTracked('a.wav', mock_send)
  // Assert
  expect(mock_send).toHaveBeenCalledOnce()
  expect(readTracking()).toBeNull()
})
