// @vitest-environment nuxt
import { afterEach, expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import { flushPromises } from '@vue/test-utils'
import ArrangementGrid from '../../components/ArrangementGrid.vue'
import PianoScore from '../../components/PianoScore.vue'
import type { RollPlayer } from '../../shared/roll/rollPlayer'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

class Recording extends EventTarget {
  readyState = 1
  duration = 18
  currentTime = 0
  paused = true
  readonly ready = Promise.withResolvers<void>()
  pause(): void { this.paused = true }
  play(): Promise<void> {
    this.paused = false
    return this.ready.promise
  }
}

afterEach(() => { vi.unstubAllGlobals() })

test('test_playback_when_seeking_while_loading_then_score_keyboard_and_room_change_together_and_stop_wins', async () => {
  // Arrange
  const stub_recording = new Recording()
  vi.stubGlobal('Audio', class { constructor() { return stub_recording } })
  const data = buildAudioScoreFixture()
  data.version.measures[3]!.staves[0]!.voices[0]!.events[0]!.notes = [{ pitch: 'E4' }]
  data.version.pedalIntervals = [{ startBeatOffset: 12, endBeatOffset: 15 }]
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { data, studio: true },
    global: { stubs: { PianoScoreSystem: true } },
  })
  const player: RollPlayer = wrapper.vm.$.exposed!.player
  try {
    await player.setMode('reference')
    await player.locate(1 / 12)
    await flushPromises()
    expect(wrapper.find('[data-state=down][data-midi="60"]').exists()).toBe(true)

    // Act
    const start = player.playPause()
    const jump = player.locate(3 / 12)
    await flushPromises()

    // Assert
    const score = wrapper.getComponent(PianoScore)
    expect(player.status).toBe('loading')
    expect(score.props('playbackPosition').measureIndex).toBe(3)
    expect(score.props('sounding')?.map(note => note.midi)).toContain(64)
    expect(player.performance).toMatchObject({ beat: 12, pedal: true })
    expect(wrapper.find('[data-state=down][data-midi="64"]').exists()).toBe(true)
    expect(wrapper.find('[data-state=down][data-midi="60"]').exists()).toBe(false)
    player.stop()
    stub_recording.ready.resolve()
    await Promise.all([start, jump])
    await flushPromises()
    expect(player.status).toBe('idle')
    expect(player.performance).toBeUndefined()
    expect(stub_recording.paused).toBe(true)
    expect(wrapper.find('[data-state=down]').exists()).toBe(false)
  } finally {
    stub_recording.ready.resolve()
    wrapper.unmount()
  }
})

test('test_playback_when_starting_from_rest_then_no_key_or_note_moves_before_the_sound_is_ready', async () => {
  // Arrange
  const stub_recording = new Recording()
  vi.stubGlobal('Audio', class { constructor() { return stub_recording } })
  const data = buildAudioScoreFixture()
  data.version.playbackStartBeat = 4
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { data, studio: true },
    global: { stubs: { PianoScoreSystem: true } },
  })
  const player: RollPlayer = wrapper.vm.$.exposed!.player
  try {
    await player.setMode('reference')

    // Act
    const start = player.playPause()
    await flushPromises()

    // Assert
    expect(player.status).toBe('loading')
    expect(player.performance).toBeUndefined()
    expect(wrapper.find('[data-state=down]').exists()).toBe(false)
    expect(wrapper.getComponent(PianoScore).props('sounding')).toBeUndefined()
    stub_recording.ready.resolve()
    await start
    await flushPromises()
    expect(player.status).toBe('playing')
    expect(player.performance).toBeDefined()
    expect(wrapper.find('[data-state=down]').exists()).toBe(true)
  } finally {
    stub_recording.ready.resolve()
    wrapper.unmount()
  }
})
