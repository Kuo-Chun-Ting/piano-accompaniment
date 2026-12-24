// @vitest-environment nuxt
import { expect, test } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PlaybackControls from '../../components/PlaybackControls.vue'

test('test_PlaybackControls_when_dragging_then_keeps_user_position_until_commit', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'playing', progress: 0.1, elapsedSeconds: 10, durationSeconds: 100,
  } })
  const slider = wrapper.get('input')
  // Act
  await slider.trigger('pointerdown')
  slider.element.value = '0.8'
  await slider.trigger('input')
  await wrapper.setProps({ progress: 0.12, elapsedSeconds: 12 })
  // Assert
  expect(slider.element.value).toBe('0.8')
  expect(wrapper.get('time[aria-label="Elapsed time"]').text()).toBe('01:20')
  expect(wrapper.get('time[aria-label="Duration"]').text()).toBe('01:40')
  await slider.trigger('change')
  expect(wrapper.emitted('seek')?.at(-1)).toEqual([0.8])
  wrapper.unmount()
})

test('test_PlaybackControls_when_playing_then_exposes_pause_and_formatted_time', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'playing', progress: 0.3, elapsedSeconds: 72, durationSeconds: 240,
  } })
  // Act
  await wrapper.get('[aria-label="Pause"]').trigger('click')
  // Assert
  expect(wrapper.emitted('toggle')).toHaveLength(1)
  expect(wrapper.get('time[aria-label="Elapsed time"]').text()).toBe('01:12')
  expect(wrapper.get('time[aria-label="Duration"]').text()).toBe('04:00')
  expect(wrapper.find('[aria-label="Stop"]').exists()).toBe(false)
  await wrapper.setProps({ status: 'paused' })
  expect(wrapper.find('[aria-label="Play"]').exists()).toBe(true)
})

test('test_PlaybackControls_when_seek_committed_then_emits_fraction', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'paused', progress: 0, elapsedSeconds: 0, durationSeconds: 240,
  } })
  // Act
  await wrapper.get('input').setValue('0.75')
  // Assert
  expect(wrapper.emitted('seek')?.at(-1)).toEqual([0.75])
})

test('test_PlaybackControls_when_score_requests_stop_then_exposes_stop_action', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'playing', progress: 0.3, elapsedSeconds: 72, durationSeconds: 240, showStop: true,
  } })
  // Act
  await wrapper.get('[aria-label="Stop"]').trigger('click')
  // Assert
  expect(wrapper.emitted('stop')).toHaveLength(1)
  await wrapper.setProps({ stopDisabled: true, disabled: true })
  expect(wrapper.get('[aria-label="Stop"]').attributes('disabled')).toBeDefined()
  expect(wrapper.get('.play').attributes('disabled')).toBeDefined()
  expect(wrapper.get('input').attributes('disabled')).toBeDefined()
})

test('test_PlaybackControls_when_fractional_then_rounds_duration_but_keeps_elapsed_time_until_end', async () => {
  // Arrange & Act
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'playing', progress: 0.5, elapsedSeconds: 16.75, durationSeconds: 33.5,
  } })
  // Assert
  expect(wrapper.get('.duration').text()).toBe('00:34')
  expect(wrapper.get('.elapsed').text()).toBe('00:16')
  expect(wrapper.get('input').attributes('aria-valuetext')).toBe('00:16 of 00:34')
  await wrapper.setProps({ status: 'paused', progress: 1, elapsedSeconds: 33.5 })
  expect(wrapper.get('.elapsed').text()).toBe('00:34')
  wrapper.unmount()
})

test('test_PlaybackControls_when_waiting_for_sound_then_can_pause_before_it_starts', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'loading', progress: .25, elapsedSeconds: 5, durationSeconds: 20,
  } })
  // Act
  await wrapper.get('.play').trigger('click')
  // Assert
  expect(wrapper.emitted('toggle')).toHaveLength(1)
  expect(wrapper.get('.play').attributes('aria-label')).toBe('Pause')
  wrapper.unmount()
})

test('test_PlaybackControls_when_drag_returns_to_origin_without_change_then_follows_the_music', async () => {
  // Arrange
  const wrapper = await mountSuspended(PlaybackControls, { props: {
    status: 'playing', progress: .1, elapsedSeconds: 10, durationSeconds: 100,
  } })
  try {
    const slider = wrapper.get('input')

    // Act
    await slider.trigger('pointerdown')
    slider.element.value = '0.7'
    await slider.trigger('input')
    await wrapper.setProps({ progress: .12, elapsedSeconds: 12 })
    slider.element.value = '0.1'
    await slider.trigger('input')
    await slider.trigger('pointerup')
    await wrapper.setProps({ progress: .14, elapsedSeconds: 14 })

    // Assert
    expect(wrapper.emitted('seek')).toBeUndefined()
    expect(slider.element.value).toBe('0.14')
    expect(wrapper.get('.elapsed').text()).toBe('00:14')
  } finally { wrapper.unmount() }
})
