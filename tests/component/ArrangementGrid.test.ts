// @vitest-environment nuxt
import { beforeEach, expect, test, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick, ref } from 'vue'
import { pitchReviewCase } from '../fixtures/scoreReview'
import { reviewTranscription } from '../../shared/audio-transcription/scoreReview'
import { noteSpans } from '../../shared/score-editing/notes'
import { applyNotation } from '../../shared/score-library/scoreDocument'
import ArrangementGrid from '../../components/ArrangementGrid.vue'
import type { ArrangementSet, ScoreMeasure, ScoreMetadata } from '../../shared/arrangement/types'

const mockUsePianoPlayback = vi.hoisted(() => vi.fn())

mockNuxtImport('usePianoPlayback', () => mockUsePianoPlayback)

const mockTogglePlayback = vi.fn()
const exportPdf = vi.hoisted(() => vi.fn())
vi.mock('../../shared/ui/scorePdf', () => ({ exportScoreAsPdf: exportPdf }))

test('test_ArrangementGrid_when_transposed_then_renders_plays_and_exports_same_notes', async () => {
  const arrangements = buildArrangementSet()
  const original = arrangements.versions[1]!
  original.keySignature = 'D'
  for (const staff of original.measures[0]!.staves) {
    staff.voices[0]!.events[0]!.notes = ['D4', 'F#4', 'A4'].map(pitch => ({ pitch }))
  }
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version'], template: '<div />' } } },
  })
  await wrapper.get('[aria-label="Score key"]').trigger('click')
  await wrapper.get('[aria-label="C major"]').trigger('click')
  await wrapper.get('button.play').trigger('click')
  await wrapper.get('[aria-label="Export score as PDF"]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalled())
  const displayed = wrapper.getComponent({ name: 'PianoScore' }).props('version')
  expect(displayed.keySignature).toBe('C')
  expect(displayed.measures[0].staves[0].voices[0].events[0].notes.map((note: { pitch: string }) => note.pitch)).toEqual(['C4', 'E4', 'G4'])
  expect(mockTogglePlayback.mock.calls[0][0]).toEqual(displayed)
  expect(exportPdf.mock.calls[0][0].version).toEqual(displayed)
  await wrapper.get('[aria-label="Score key"]').trigger('click')
  await wrapper.get('[aria-label="Up one semitone"]').trigger('click')
  expect(wrapper.get('output').text()).toBe('−1 semitone')
  await wrapper.get('[aria-label="D major"]').trigger('click')
  expect(wrapper.getComponent({ name: 'PianoScore' }).props('version')).toEqual(original)
})
const mockSeekPlayback = vi.fn()
const mockChangePlaybackTempo = vi.fn()
const mockStopPlayback = vi.fn()
const mockSetPlaybackMode = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  mockUsePianoPlayback.mockReturnValue({
    status: ref('idle'),
    errorMessage: ref(null),
    mode: ref('score'),
    position: ref({
      elapsedSeconds: 0,
      totalDurationSeconds: 0,
      progress: 0,
      measureIndex: 0,
      measureProgress: 0,
    }),
    togglePlayback: mockTogglePlayback,
    previewPitch: vi.fn(),
    seekPlayback: mockSeekPlayback,
    changePlaybackTempo: mockChangePlaybackTempo,
    setPlaybackMode: mockSetPlaybackMode,
    stopPlayback: mockStopPlayback,
  })
})

test('test_ArrangementGrid_when_play_is_clicked_then_plays_rich_version_at_source_tempo', async () => {
  // Arrange
  const wrapper = await mountArrangementGrid()

  // Act
  await wrapper.get('button.play').trigger('click')

  // Assert
  expect(wrapper.get('input[aria-label="Playback BPM"]').attributes('value')).toBe('72')
  expect(mockTogglePlayback).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'rich' }),
    72,
  )
})

test('test_ArrangementGrid_when_version_changes_then_stops_and_plays_selected_version', async () => {
  // Arrange
  const wrapper = await mountArrangementGrid()

  // Act
  await wrapper.get('[aria-label="Arrangement versions"] button:first-child').trigger('click')
  await wrapper.get('button.play').trigger('click')

  // Assert
  expect(mockStopPlayback).toHaveBeenCalledOnce()
  expect(mockTogglePlayback).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'easy' }),
    72,
  )
})

test('test_ArrangementGrid_when_version_switcher_is_hidden_then_keeps_playback_controls', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: {
      active: true,
      arrangements: buildArrangementSet(),
      chart: buildScoreMetadata(),
      showVersionSwitcher: false,
    },
    global: {
      stubs: {
        PianoScore: {
          template: '<div data-test="piano-score" />',
        },
      },
    },
  })

  // Act
  const versionSwitcher = wrapper.find('[aria-label="Arrangement versions"]')

  // Assert
  expect(versionSwitcher.exists()).toBe(false)
  expect(wrapper.find('button.play').exists()).toBe(true)
  expect(wrapper.find('button.stop').exists()).toBe(true)
  expect(wrapper.find('input[aria-label="Playback progress"]').exists()).toBe(true)
  expect(wrapper.find('input[aria-label="Playback BPM"]').exists()).toBe(true)
  expect(wrapper.get('.player-controls [aria-label="Playback source"]').text()).toBe('Score')
  expect(wrapper.find('details[aria-label="Playback source menu"]').exists()).toBe(false)
})

test('test_ArrangementGrid_when_reference_audio_is_available_then_selects_source_from_transport', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: {
      active: true,
      arrangements: buildArrangementSet(),
      chart: buildScoreMetadata(),
      referenceAudio: {
        src: 'piano.wav',
        scoreStartSeconds: 8.79,
        sourceBpm: 71,
        beatSeconds: [8.79, 9.61, 10.48],
      },
    },
    global: {
      stubs: {
        PianoScore: { template: '<div data-test="piano-score" />' },
      },
    },
  })

  // Act
  await wrapper.get('[aria-label="Original Piano"]').trigger('click')

  // Assert
  expect(wrapper.findAll('button.play')).toHaveLength(1)
  expect(wrapper.find('audio[controls]').exists()).toBe(false)
  expect(wrapper.get('.player-controls [aria-label="Playback source"]').text()).toContain('Score')
  expect(wrapper.find('details[aria-label="Playback source menu"]').exists()).toBe(true)
  expect(wrapper.get('.player-controls').find('button.play').exists()).toBe(true)
  expect(wrapper.get('.player-controls').find('input[aria-label="Playback progress"]').exists()).toBe(true)
  expect(mockSetPlaybackMode).toHaveBeenCalledWith(
    'reference',
    expect.objectContaining({ level: 'rich' }),
    72,
  )
})

test('test_ArrangementGrid_when_tempo_changes_then_forwards_selected_version_and_bpm', async () => {
  // Arrange
  const wrapper = await mountArrangementGrid()
  const input = wrapper.get('input[aria-label="Playback BPM"]')

  // Act
  ;(input.element as HTMLInputElement).value = '96'
  await input.trigger('change')

  // Assert
  expect(mockChangePlaybackTempo).toHaveBeenCalledWith(
    expect.objectContaining({ level: 'rich' }),
    96,
  )
})

test('test_ArrangementGrid_when_arrangement_has_blocking_issue_then_hides_score_controls', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  arrangements.blockingIssues = ['Unsupported chord: H13']

  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: {
      active: true,
      arrangements,
      chart: buildScoreMetadata(),
    },
  })

  // Assert
  expect(wrapper.text()).toContain('Unsupported chord: H13')
  expect(wrapper.find('button.play').exists()).toBe(false)
})

async function mountArrangementGrid() {
  return mountSuspended(ArrangementGrid, {
    props: {
      active: true,
      arrangements: buildArrangementSet(),
      chart: buildScoreMetadata(),
    },
    global: {
      stubs: {
        PianoScore: {
          template: '<div data-test="piano-score" />',
        },
      },
    },
  })
}

function buildArrangementSet(): ArrangementSet {
  return {
    mood: 'spacious-ballad',
    blockingIssues: [],
    versions: [
      { level: 'easy', measures: [buildScoreMeasure(1), buildScoreMeasure(2)] },
      { level: 'rich', measures: [buildScoreMeasure(1), buildScoreMeasure(2)] },
    ],
  }
}

function buildScoreMeasure(index: number): ScoreMeasure {
  return {
    sectionId: 'verse',
    sectionLabel: 'Verse',
    index,
    chordSymbols: ['C'],
    lyrics: [],
    intensity: 'medium',
    staves: [
      {
        id: 'treble',
        clef: 'treble',
        voices: [{ id: 'treble-1', events: [{ startBeat: 1, durationBeats: 4, notes: [] }] }],
      },
      {
        id: 'bass',
        clef: 'bass',
        voices: [{ id: 'bass-1', events: [{ startBeat: 1, durationBeats: 4, notes: [] }] }],
      },
    ],
  }
}

function buildScoreMetadata(): ScoreMetadata {
  return { title: 'Fixture Song', tempo: 72 }
}

test('test_ArrangementGrid_when_undoing_move_then_restores_lyric_and_selection_without_refocusing_after_reflow', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const version = arrangements.versions[1]!
  version.measures = Array.from({ length: 8 }, (_, index) => buildScoreMeasure(index + 1))
  const original = version.measures.map((_, index) => index === 3 ? [{ startBeat: 4.5, text: '想' }] : [])
  version.measures.forEach((measure, index) => { measure.lyrics = original[index]! })
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: {
      stubs: {
        PianoScoreSystem: {
          name: 'PianoScoreSystem', props: ['system'],
          template: '<div><slot name="lyrics" :anchors="[]" :bars="[]" /></div>',
        },
        ScoreLyricEditor: { name: 'ScoreLyricEditor', props: ['lyrics', 'focusRequest'], template: '<div />' },
      },
    },
  })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const fields = () => wrapper.findAllComponents({ name: 'ScoreLyricEditor' })
  const before = { measureIndex: 3, beat: 4.5, start: 0, end: 1 }
  const after = { measureIndex: 4, beat: 1, start: 0, end: 1 }
  const moved = original.slice()
  moved[3] = []
  moved[4] = [{ startBeat: 1, text: '想' }]

  // Act & Assert
  fields()[0]!.vm.$emit('change', moved)
  fields()[0]!.vm.$emit('moveFocus', { before, after })
  await nextTick()
  expect(fields()[1]!.props('lyrics')[4]).toEqual(moved[4])
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  const first = fields()[0]!
  expect(first.props('lyrics')).toEqual(original)
  const request = first.props('focusRequest')
  expect(request).toEqual(before)
  first.vm.$emit('focusApplied', request)
  await wrapper.vm.$nextTick()
  expect(first.props('focusRequest')).toBeNull()

  const long = original.slice()
  long[0] = [{ startBeat: 4.5, text: 'We could leave the lights on tonight' }]
  first.vm.$emit('change', long)
  first.vm.$emit('layoutCommit')
  await nextTick()
  const lineStarts = () => wrapper.findAllComponents({ name: 'PianoScoreSystem' }).map(row => row.props('system').startMeasureIndex)
  expect(lineStarts()).toEqual([0, 1, 5])
  expect(fields().every(field => field.props('focusRequest') === null)).toBe(true)
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  expect(fields()[0]!.props('lyrics')).toEqual(original)
  expect(lineStarts()).toEqual([0, 4])
  wrapper.unmount()
})

test('test_ArrangementGrid_when_lyrics_save_fails_then_keeps_draft_for_retry_and_pdf', async () => {
  // Arrange
  const saveScore = vi.fn().mockRejectedValueOnce(new Error()).mockResolvedValue(undefined)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const edited = [[{ startBeat: 1.5, text: '陪你' }], []]

  // Act & Assert
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  await wrapper.get('[aria-label="Save"]').trigger('click')
  await nextTick()
  expect(wrapper.get('[role=alert]').text()).toContain('Could not save')
  expect(sheet.props('draftLyrics')).toEqual(edited)
  await wrapper.get('[aria-label="Save"]').trigger('click')
  expect(saveScore).toHaveBeenNthCalledWith(2, { lyrics: edited })
  await wrapper.get('[aria-label="Export score as PDF"]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalled())
  expect(exportPdf.mock.calls[0][0].version.measures[0].lyrics).toEqual(edited[0])
  wrapper.unmount()
})

test('opening the lyrics editor previews the current playback bar on each visit', async () => {
  const playback = mockUsePianoPlayback()
  playback.position.value.measureIndex = 1
  playback.position.value.elapsedSeconds = 4
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: { stubs: { PianoScore: true } },
  })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  expect(wrapper.find('[aria-label="Replay bar 2"]').exists()).toBe(true)
  await wrapper.get('.score-actions button:nth-child(3)').trigger('click')
  playback.position.value.measureIndex = 0
  playback.position.value.elapsedSeconds = 0
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  expect(wrapper.find('[aria-label="Replay bar 1"]').exists()).toBe(true)
})

test('test_ArrangementGrid_when_mounted_with_draft_then_resumes_editing_with_undo_to_saved_lyrics', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const draftLyrics = arrangements.versions[1]!.measures.map(() => [{ startBeat: 1, text: '草稿' }])

  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveScore: vi.fn(), scoreDraft: { lyrics: draftLyrics } },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })

  // Assert
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  expect(sheet.props('editingLyrics')).toBe(true)
  expect(sheet.props('draftLyrics')).toEqual(draftLyrics)
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  expect(sheet.props('draftLyrics')).not.toEqual(draftLyrics)
})

test('test_ArrangementGrid_when_undo_keys_pressed_with_an_input_method_then_undoes_and_redoes', async () => {
  // Arrange: a Chinese input method reports its own character for the Z key.
  const arrangements = buildArrangementSet()
  const draftLyrics = arrangements.versions[1]!.measures.map(() => [{ startBeat: 1, text: '草稿' }])
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveScore: vi.fn(), scoreDraft: { lyrics: draftLyrics } },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  const press = async (shiftKey: boolean) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ㄈ', code: 'KeyZ', metaKey: true, shiftKey, bubbles: true, cancelable: true }))
    await nextTick()
  }

  // Act & Assert
  await press(false)
  expect(sheet.props('draftLyrics')).not.toEqual(draftLyrics)
  await press(true)
  expect(sheet.props('draftLyrics')).toEqual(draftLyrics)
  wrapper.unmount()
})

test('test_ArrangementGrid_when_draft_changes_or_edit_cancelled_then_emits_draft_change', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const edited = sheet.props('draftLyrics').map(() => [{ startBeat: 1.5, text: '陪你' }])

  // Act
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  await wrapper.findAll('.score-actions button').find(button => button.text() === 'Cancel')!.trigger('click')

  // Assert
  const dialog = wrapper.get('dialog[open]')
  expect(dialog.text()).toContain('Discard changes?')
  expect(wrapper.emitted('draftChange')).toEqual([[{ lyrics: edited }]])
  await dialog.get('.discard').trigger('click')
  expect(wrapper.emitted('draftChange')).toEqual([[{ lyrics: edited }], [null]])
  wrapper.unmount()
})

test('test_ArrangementGrid_when_lyric_typed_without_committing_then_emits_it_as_draft_until_edit_closes', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const typed = sheet.props('draftLyrics').map(() => [{ startBeat: 1, text: '陪' }])

  // Act
  sheet.vm.$emit('typingLyrics', typed)
  await nextTick()
  await wrapper.findAll('.score-actions button').find(button => button.text() === 'Cancel')!.trigger('click')
  await nextTick()

  // Assert
  expect(wrapper.emitted('draftChange')).toEqual([[{ lyrics: typed }], [null]])
})

test('test_ArrangementGrid_when_typed_lyric_withdrawn_then_drafts_committed_edits_again', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const edited = sheet.props('draftLyrics').map(() => [{ startBeat: 1.5, text: '陪你' }])
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  const typed = edited.map(() => [{ startBeat: 1.5, text: '陪你走' }])
  sheet.vm.$emit('typingLyrics', typed)
  await nextTick()

  // Act
  sheet.vm.$emit('typingLyrics', null)
  await nextTick()

  // Assert
  expect(wrapper.emitted('draftChange')).toEqual([[{ lyrics: edited }], [{ lyrics: typed }], [{ lyrics: edited }]])
})

test('test_ArrangementGrid_when_mounted_with_offset_then_shows_transposed_and_emits_key_changes', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const original = arrangements.versions[1]!
  original.keySignature = 'D'
  for (const staff of original.measures[0]!.staves) {
    staff.voices[0]!.events[0]!.notes = ['D4', 'F#4', 'A4'].map(pitch => ({ pitch }))
  }

  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), transposeOffset: -2 },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version'], template: '<div />' } } },
  })
  await wrapper.get('[aria-label="Score key"]').trigger('click')
  await wrapper.get('[aria-label="D major"]').trigger('click')

  // Assert
  expect(wrapper.emitted('transpose')).toEqual([[0]])
  expect(wrapper.getComponent({ name: 'PianoScore' }).props('version').keySignature).toBe('D')
})

test('test_ArrangementGrid_when_key_changed_while_editing_then_keeps_draft_history_and_bar', async () => {
  // Arrange
  const playback = mockUsePianoPlayback()
  playback.position.value.measureIndex = 1
  playback.position.value.elapsedSeconds = 4
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const edit = wrapper.get('[aria-label="Edit score"]')
  expect(edit.text()).toBe('')
  await edit.trigger('click')
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  const edited = sheet.props('draftLyrics').map(() => [{ startBeat: 1, text: '陪你' }])
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  const key = sheet.props('version').keySignature

  // Act
  await wrapper.get('[aria-label="Score key"]').trigger('click')
  await wrapper.get('[aria-label="Up one semitone"]').trigger('click')

  // Assert
  expect(wrapper.get('.edit-mode').text()).toBe('Edit')
  expect(sheet.props('version').keySignature).not.toBe(key)
  expect(sheet.props('editingLyrics')).toBe(true)
  expect(sheet.props('draftLyrics')).toEqual(edited)
  expect(wrapper.get('[aria-label="Undo"]').attributes('disabled')).toBeUndefined()
  expect(wrapper.find('[aria-label="Replay bar 2"]').exists()).toBe(true)
})

async function mountReading(status = 'idle') {
  const playback = mockUsePianoPlayback()
  playback.status.value = status
  return mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: vi.fn() },
    slots: { navigation: '<button class="back">Scores</button>' },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version'], template: '<div class="score-sheet"><div class="system-row"/><div class="system-row"/></div>' } } },
    attachTo: document.body,
  })
}

test('test_ArrangementGrid_when_reading_mode_entered_while_playing_then_pauses_and_shows_only_score', async () => {
  // Arrange
  const wrapper = await mountReading('playing')

  // Act
  await wrapper.get('[aria-label="Reading mode"]').trigger('click')
  wrapper.getComponent({ name: 'PianoScore' }).vm.$emit('seekMeasure', 1, 0)
  await nextTick()

  // Assert
  expect(mockTogglePlayback).toHaveBeenCalledTimes(1)
  expect(wrapper.find('[data-score-controls]').exists()).toBe(false)
  expect(wrapper.find('.back').exists()).toBe(false)
  expect(wrapper.findComponent({ name: 'PianoScore' }).exists()).toBe(true)
  expect(mockSeekPlayback).not.toHaveBeenCalled()
  await wrapper.get('[aria-label="Exit reading mode"]').trigger('click')
  expect(wrapper.find('[data-score-controls]').exists()).toBe(true)
  expect(wrapper.find('.back').exists()).toBe(true)
  expect(mockTogglePlayback).toHaveBeenCalledTimes(1)
  wrapper.unmount()
})

test('test_ArrangementGrid_when_F_and_Esc_pressed_then_enters_and_leaves_reading_mode_outside_editing', async () => {
  // Arrange
  const wrapper = await mountReading()
  const press = async (key: string, code: string, target: EventTarget = window) => {
    target.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }))
    await nextTick()
  }
  const reading = () => wrapper.find('[aria-label="Exit reading mode"]').exists()

  // Act & Assert
  const input = document.createElement('input')
  document.body.append(input)
  await press('f', 'KeyF', input)
  expect(reading()).toBe(false)
  input.type = 'range'
  await press('f', 'KeyF', input)
  expect(reading()).toBe(true)
  expect(mockTogglePlayback).not.toHaveBeenCalled()
  await press('Escape', 'Escape')
  expect(reading()).toBe(false)
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  expect(wrapper.find('[aria-label="Reading mode"]').exists()).toBe(false)
  await press('f', 'KeyF')
  expect(reading()).toBe(false)
  input.remove()
  wrapper.unmount()
})

test('test_ArrangementGrid_when_reading_mode_uses_fullscreen_then_only_leaving_its_fullscreen_leaves_it', async () => {
  // Arrange: a browser whose fullscreen changes arrive after the request, as real ones do,
  // and that loses a request made while it is still leaving fullscreen.
  let current: Element | null = null
  let finishExit: (() => void) | undefined
  let requestedWhileExiting = false
  const changeTo = async (element: Element | null) => {
    current = element
    document.dispatchEvent(new Event('fullscreenchange'))
    await nextTick()
  }
  Object.defineProperty(document, 'fullscreenElement', { configurable: true, get: () => current })
  const requestFullscreen = vi.fn(() => {
    requestedWhileExiting ||= finishExit !== undefined
    return Promise.resolve()
  })
  HTMLElement.prototype.requestFullscreen = requestFullscreen
  document.exitFullscreen = vi.fn(() => new Promise<void>((resolve) => {
    finishExit = () => {
      finishExit = undefined
      resolve()
    }
  }))
  const wrapper = await mountReading()
  const reading = () => wrapper.find('[aria-label="Exit reading mode"]').exists()
  try {
    await wrapper.get('[aria-label="Reading mode"]').trigger('click')
    await changeTo(wrapper.element)

    // Act: Esc leaves, and F comes back before the browser has left fullscreen.
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' }))
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }))
    await nextTick()
    await changeTo(null)
    finishExit?.()
    await new Promise(resolve => setTimeout(resolve, 0))

    // Assert: the second request waits for the exit, so reading mode and fullscreen stay together.
    expect(requestedWhileExiting).toBe(false)
    expect(requestFullscreen.mock.contexts.filter(element => element === wrapper.element)).toHaveLength(2)
    expect(reading()).toBe(true)

    // Act & Assert: leaving fullscreen the browser's own way leaves reading mode.
    await changeTo(wrapper.element)
    await changeTo(null)
    expect(reading()).toBe(false)
  } finally {
    wrapper.unmount()
    delete (document as { fullscreenElement?: unknown }).fullscreenElement
    delete (HTMLElement.prototype as Partial<HTMLElement>).requestFullscreen
    delete (document as Partial<Document>).exitFullscreen
  }
})

test('test_ArrangementGrid_when_reading_mode_idle_then_hides_exit_button_until_pointer_moves', async () => {
  // Arrange
  vi.useFakeTimers()
  const wrapper = await mountReading()
  try {
    await wrapper.get('[aria-label="Reading mode"]').trigger('click')
    const chrome = () => wrapper.get('.reading-chrome')

    // Act
    await vi.advanceTimersByTimeAsync(2000)
    const hidden = chrome().classes('idle')
    await wrapper.get('.reading').trigger('pointermove')

    // Assert
    expect(hidden).toBe(true)
    expect(chrome().classes('idle')).toBe(false)
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

test('test_ArrangementGrid_when_editing_during_playback_then_undo_restores_schedule_and_pdf_uses_saved_markings', async () => {
  // Arrange
  const playback = mockUsePianoPlayback()
  playback.status.value = 'playing'
  const mock_saveScore = vi.fn().mockResolvedValue(undefined)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: mock_saveScore },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'title', 'tempo'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  const pedalIntervals = [{ startBeatOffset: 0, endBeatOffset: 2 }]
  // Act
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  sheet.vm.$emit('editScore', { pedalIntervals })
  await nextTick()
  // Assert
  expect(mockChangePlaybackTempo).toHaveBeenLastCalledWith(expect.objectContaining({ pedalIntervals }), 72)
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  expect(mockChangePlaybackTempo.mock.calls.at(-1)![0].pedalIntervals).toBeUndefined()
  await wrapper.get('[aria-label="Redo"]').trigger('click')
  sheet.vm.$emit('editScore', { title: 'New title', keySignature: 'F', tempo: 88 })
  await nextTick()
  expect(wrapper.get<HTMLInputElement>('[aria-label="Playback BPM"]').element.value).toBe('88')
  await wrapper.get('[aria-label="Save"]').trigger('click')
  expect(mock_saveScore).toHaveBeenCalledWith(expect.objectContaining({ title: 'New title', keySignature: 'F', tempo: 88, pedalIntervals }))
  await wrapper.get('[aria-label="Export score as PDF"]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledWith({
    scoreTitle: 'New title', version: expect.objectContaining({ pedalIntervals, keySignature: 'F' }), tempo: 88,
  }))
  wrapper.unmount()
})

test('test_ArrangementGrid_when_reopening_edited_pitches_then_keeps_source_key_for_transposition', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const edited = arrangements.versions[1]!
  const sourceVersion = structuredClone(edited)
  for (const [version, chord] of [[sourceVersion, ['D4', 'F#4', 'A4']], [edited, ['G4', 'B4', 'D5']]] as const) {
    for (const measure of version.measures) {
      for (const staff of measure.staves) {
        for (const event of staff.voices[0]!.events) event.notes = chord.map(pitch => ({ pitch }))
      }
    }
  }
  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), sourceVersion, transposeOffset: -2 },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version'], template: '<div />' } } },
  })
  // Assert
  expect(wrapper.get('[aria-label="Score key"]').text()).toContain('C major')
  expect(wrapper.getComponent({ name: 'PianoScore' }).props('version').keySignature).toBe('C')
  wrapper.unmount()
})

test('test_ArrangementGrid_when_practice_tempo_set_then_marking_undo_and_save_keep_practice_speed', async () => {
  // Arrange
  const mock_saveScore = vi.fn().mockResolvedValue(undefined)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveScore: mock_saveScore },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['tempo'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  const practice = wrapper.get<HTMLInputElement>('[aria-label="Playback BPM"]')
  await practice.setValue('80')
  // Act
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  sheet.vm.$emit('editScore', { tempo: 110 })
  await nextTick()
  // Assert
  expect(sheet.props('tempo')).toBe(110)
  expect(practice.element.value).toBe('80')
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  expect(sheet.props('tempo')).toBe(72)
  expect(practice.element.value).toBe('80')
  await wrapper.get('[aria-label="Redo"]').trigger('click')
  await wrapper.get('[aria-label="Save"]').trigger('click')
  await vi.waitFor(() => expect(mock_saveScore).toHaveBeenCalledWith(expect.objectContaining({ tempo: 110 })))
  expect(practice.element.value).toBe('80')
  await wrapper.get('button.play').trigger('click')
  expect(mockTogglePlayback).toHaveBeenLastCalledWith(expect.anything(), 80)
  await wrapper.get('[aria-label="Export score as PDF"]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalledWith(expect.objectContaining({ tempo: 110 })))
  wrapper.unmount()
})

test('test_ArrangementGrid_when_reviewing_a_draft_then_navigates_from_the_last_decision_and_restores_it_on_undo', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const version = arrangements.versions[1]!
  version.suggestions = ['first', 'middle', 'last'].map((id, at) =>
    ({ id, at, kind: 'repeat', staff: 'treble', pitch: 'C4' }))
  const openSuggestion = vi.fn()
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveScore: vi.fn(),
      scoreDraft: { lyrics: [[], []], reviewed: ['middle'] } },
    global: { stubs: { PianoScore: { name: 'PianoScore', methods: { openSuggestion }, template: '<div />' } } },
  })
  const review = () => wrapper.get('[aria-label="Review suggestions"]')
  // Act & Assert
  expect(review().text()).toBe('2')
  await review().get('[aria-label="Next suggestion"]').trigger('click')
  expect(openSuggestion).toHaveBeenLastCalledWith(version.suggestions![2])
  await review().get('[aria-label="Previous suggestion"]').trigger('click')
  expect(openSuggestion).toHaveBeenLastCalledWith(version.suggestions![0])
  await wrapper.get('[aria-label="Undo"]').trigger('click')
  expect(review().text()).toBe('3')
  await review().get('[aria-label="Previous suggestion"]').trigger('click')
  expect(openSuggestion).toHaveBeenLastCalledWith(version.suggestions![2])
  wrapper.unmount()
})

test('test_ArrangementGrid_when_exporting_then_checks_fields_and_keeps_uncommitted_lyrics', async () => {
  // Arrange
  const saveScore = vi.fn()
  const exportScore = vi.fn()
  const canSave = vi.fn().mockReturnValue(false)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), transposeOffset: 2, saveScore, exportScore },
    global: { stubs: { PianoScore: { name: 'PianoScore', methods: { canSave }, template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit score"]').trigger('click')
  const lyrics = [[{ startBeat: 1, text: '陪' }], []]
  sheet.vm.$emit('typingLyrics', lyrics)
  // Act & Assert
  await wrapper.get('[aria-label=Export]').trigger('click')
  await wrapper.findAll('[role=menuitem]')[1]!.trigger('click')
  expect(exportScore).not.toHaveBeenCalled()
  canSave.mockReturnValue(true)
  await wrapper.get('[aria-label=Export]').trigger('click')
  await wrapper.findAll('[role=menuitem]')[1]!.trigger('click')
  expect(exportScore).toHaveBeenCalledWith({ lyrics }, { transposeOffset: 2 })
  await wrapper.get('[aria-label=Export]').trigger('click')
  await wrapper.get('[role=menuitem]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalled())
  expect(exportPdf.mock.calls[0][0].version.measures[0].lyrics).toEqual(lyrics[0])
  expect(saveScore).not.toHaveBeenCalled()
  expect(wrapper.find('[aria-label="Undo"]').exists()).toBe(true)
  wrapper.unmount()
})

test('test_ArrangementGrid_when_imported_score_has_only_easy_level_then_displays_it', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  arrangements.versions = arrangements.versions.filter(version => version.level === 'easy')
  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), showVersionSwitcher: false, exportScore: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version'], template: '<div />' } } },
  })
  // Assert
  expect(wrapper.getComponent({ name: 'PianoScore' }).props('version').level).toBe('easy')
  expect(wrapper.find('[aria-label=Export]').exists()).toBe(true)
  wrapper.unmount()
})

test('test_ArrangementGrid_when_reading_by_touch_then_tap_stays_and_swipe_turns_one_page', async () => {
  // Arrange
  const wrapper = await mountReading()
  const stage = wrapper.get('.score-stage').element
  Object.defineProperties(stage, { clientWidth: { value: 600 }, clientHeight: { value: 400 } })
  const sheet = wrapper.get('.score-sheet')
  Object.defineProperties(sheet.element, { offsetWidth: { value: 600 }, offsetHeight: { value: 700 } })
  sheet.findAll('.system-row').forEach(({ element }, index) => {
    Object.defineProperties(element, { offsetTop: { value: index * 350 }, offsetHeight: { value: 300 } })
  })
  const touch = (type: string, clientX: number) =>
    window.dispatchEvent(new PointerEvent(type, { pointerType: 'touch', isPrimary: true, clientX }))
  await wrapper.get('[aria-label="Reading mode"]').trigger('click')
  await nextTick()

  // Act & Assert
  vi.useFakeTimers()
  try {
    touch('pointerdown', 500)
    touch('pointerup', 500)
    await vi.runOnlyPendingTimersAsync()
    expect(wrapper.get('.reading-page').text()).toBe('1 / 2')
    touch('pointerdown', 500)
    touch('pointerup', 50)
    await vi.runOnlyPendingTimersAsync()
    expect(wrapper.get('.reading-page').text()).toBe('2 / 2')
  } finally {
    wrapper.unmount()
    vi.useRealTimers()
  }
})

async function mountEditorGrid(arrangements = buildArrangementSet(), transposeOffset = 0) {
  const saveScore = vi.fn().mockResolvedValue(undefined)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveScore, transposeOffset },
    global: { stubs: { PianoScoreSystem: true, teleport: true } },
  })
  const click = (label: string) => wrapper.get(`[aria-label="${label}"]`).trigger('click')
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  const editor = () => wrapper.getComponent({ name: 'ScoreEditPanel' }).props('editor')
  async function discard() {
    await wrapper.findAll('.score-actions button').find(button => button.text() === 'Cancel')!.trigger('click')
    await wrapper.get('dialog[open] .discard').trigger('click')
  }
  await click('Edit score')
  return { wrapper, sheet, editor, click, discard, saveScore }
}

test('test_ArrangementGrid_when_invalid_chord_or_blank_title_then_blocks_save_until_corrected', async () => {
  // Arrange
  const { wrapper, editor, click, saveScore } = await mountEditorGrid()

  // Act & Assert
  editor().select({ kind: 'chord', at: 0 })
  await nextTick()
  const chord = wrapper.get('[aria-label="Chord name"]')
  await chord.setValue('!?')
  await click('Save')
  expect(wrapper.get('[role=alert]').text()).toContain('Enter a chord')
  expect(saveScore).not.toHaveBeenCalled()
  await chord.setValue('Bb/D')
  await wrapper.get('.done').trigger('click')
  await wrapper.get('.edit-heading').trigger('click')
  const title = wrapper.get('.editor input:not([type])')
  await title.setValue('  ')
  const tempo = wrapper.get('.editor input[type=number]')
  await tempo.setValue('110')
  await tempo.trigger('keydown', { key: 'Enter' })
  await click('Save')
  expect(wrapper.get('[role=alert]').text()).toContain('Enter a title')
  expect(saveScore).not.toHaveBeenCalled()
  await title.setValue('New title')
  await click('Save')
  expect(saveScore).toHaveBeenCalledOnce()
  expect(saveScore.mock.calls[0]![0]).toMatchObject({
    title: 'New title', tempo: 110, bars: { 0: { chords: [{ startBeat: 1, symbol: 'Bb/D' }] } },
  })
  wrapper.unmount()
})

test('test_ArrangementGrid_when_editing_transposed_note_then_saves_original_key_hand_and_finger', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const original = arrangements.versions[1]!
  original.keySignature = 'D'
  original.measures[0]!.staves[0]!.voices[0]!.events[0]!.notes = [{ pitch: 'D4' }]
  const { wrapper, editor, click, saveScore } = await mountEditorGrid(arrangements, -2)
  const note = editor().findNote({ staff: 'treble', pitch: 'C4', at: 0 })

  // Act
  editor().select({ kind: 'note', at: 0, note, group: false })
  await nextTick()
  await click('Raise note')
  await click('Finger 2')
  await click('Left hand')
  await click('Save')

  // Assert
  const saved = applyNotation(original, saveScore.mock.calls[0]![0])
  expect(noteSpans(saved)).toMatchObject([{ pitch: 'E4', staff: 'bass', finger: 2 }])
  wrapper.unmount()
})

test('test_ArrangementGrid_when_pin_toggled_then_keeps_selection_current_and_resets_pin_on_exit', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  for (const bar of arrangements.versions[1]!.measures) {
    bar.staves[0]!.voices[0]!.events[0]!.notes = [{ pitch: bar.index === 1 ? 'C4' : 'D4' }]
  }
  const { wrapper, editor, click } = await mountEditorGrid(arrangements)
  const pin = () => wrapper.get('[aria-label="Pin panel"]').attributes('aria-pressed')
  async function select(at: number, pitch: string) {
    const note = editor().findNote({ staff: 'treble', pitch, at })
    editor().select({ kind: 'note', at, note, group: false })
    await nextTick()
  }

  // Act & Assert
  await select(0, 'C4')
  await click('Pin panel')
  await select(4, 'D4')
  expect(pin()).toBe('true')
  expect(wrapper.get('.editor strong').text()).toBe('D4')
  await click('Pin panel')
  await select(0, 'C4')
  expect(pin()).toBe('false')
  expect(wrapper.get('.editor strong').text()).toBe('C4')
  await click('Pin panel')
  await click('Save')
  await click('Edit score')
  await select(4, 'D4')
  expect(pin()).toBe('false')
  wrapper.unmount()
})

test('test_ArrangementGrid_when_reviewing_suggestions_then_only_saves_explicit_decisions_after_undo', async () => {
  // Arrange
  const { version, input, timeline, energy } = pitchReviewCase()
  const reviewed = reviewTranscription(version, input, timeline, energy, [])
  const arrangements = buildArrangementSet()
  arrangements.versions[1] = reviewed
  const { wrapper, sheet, click, saveScore } = await mountEditorGrid(arrangements, 2)
  const decide = (action: string) => wrapper.findAll('.suggestion button').find(button => button.text() === action)!.trigger('click')
  const pitches = () => noteSpans(sheet.props('version')).map(note => note.pitch)
  const original = pitches()

  // Act & Assert
  await click('Next suggestion')
  await decide('Skip')
  await click('Preview A4')
  expect(mockUsePianoPlayback().previewPitch).toHaveBeenLastCalledWith('A4')
  expect(pitches()).toEqual(original)
  expect(sheet.props('version').suggestions).toHaveLength(2)
  await decide('Change to A4')
  expect(pitches()[1]).toBe('A4')
  await click('Undo')
  expect(pitches()).toEqual(original)
  await click('Redo')
  await click('Next suggestion')
  await decide('Delay pedal')
  expect(sheet.props('version').pedalIntervals).not.toEqual(reviewed.pedalIntervals)
  await click('Undo')
  expect(sheet.props('version').pedalIntervals).toEqual(reviewed.pedalIntervals)
  await click('Next suggestion')
  await decide('Keep')
  await click('Save')
  const edits = saveScore.mock.calls[0]![0]
  expect(edits.reviewed).toEqual(reviewed.suggestions!.map(issue => issue.id))
  const saved = applyNotation(reviewed, edits)
  expect(noteSpans(saved).map(note => note.pitch)).toEqual(['F#4', 'G4', 'A4'])
  expect(saved.pedalIntervals).toEqual(reviewed.pedalIntervals)
  wrapper.unmount()
})

test('test_ArrangementGrid_when_discarding_review_then_restores_notes_pedal_tempo_and_suggestions', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const version = arrangements.versions[1]!
  version.measures[0]!.staves[0]!.voices[0]!.events[0]!.notes = [{ pitch: 'C4' }]
  version.suggestions = [{ kind: 'pitch', id: 'pitch', at: 0, staff: 'treble', pitch: 'C4', chord: 'D', candidates: ['C#4'] }]
  version.pedalIntervals = [{ startBeatOffset: 0, endBeatOffset: 3 }]
  const { wrapper, sheet, editor, click, discard, saveScore } = await mountEditorGrid(arrangements)
  const practice = wrapper.get<HTMLInputElement>('[aria-label="Playback BPM"]')
  await practice.setValue('80')

  // Act
  await click('Next suggestion')
  await wrapper.findAll('.suggestion button').find(button => button.text() === 'Keep')!.trigger('click')
  expect(wrapper.find('[aria-label="Next suggestion"]').exists()).toBe(false)
  editor().addNote('treble', 0, 'E4')
  await nextTick()
  sheet.vm.$emit('editScore', { tempo: 110, pedalIntervals: [{ startBeatOffset: 1, endBeatOffset: 3 }] })
  await nextTick()
  expect(sheet.props('tempo')).toBe(110)
  expect(noteSpans(sheet.props('version'))).toHaveLength(2)
  expect(sheet.props('version').pedalIntervals[0].startBeatOffset).toBe(1)
  await discard()

  // Assert
  expect(sheet.props('tempo')).toBe(72)
  expect(practice.element.value).toBe('80')
  expect(noteSpans(sheet.props('version'))).toEqual(noteSpans(version))
  expect(sheet.props('version').pedalIntervals).toEqual(version.pedalIntervals)
  await click('Edit score')
  expect(wrapper.get('[aria-label="Review suggestions"]').text()).toBe('1')
  expect(saveScore).not.toHaveBeenCalled()
  wrapper.unmount()
})
