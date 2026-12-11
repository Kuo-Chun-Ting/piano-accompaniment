// @vitest-environment nuxt
import { beforeEach, expect, test, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import { nextTick, ref } from 'vue'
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

test('test_ArrangementGrid_when_lyrics_saved_then_editor_undo_and_pdf_use_same_lyrics', async () => {
  const saveLyrics = vi.fn().mockResolvedValue(undefined)
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveLyrics },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version','editingLyrics','draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({name: 'PianoScore'})
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
  const edited = sheet.props('draftLyrics').map(() => [{startBeat: 1.5, text: '陪你'}])
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  await wrapper.get('[aria-label="Undo lyric edit"]').trigger('click')
  expect(sheet.props('draftLyrics')).not.toEqual(edited)
  await wrapper.get('[aria-label="Redo lyric edit"]').trigger('click')
  await wrapper.get('[aria-label="Save lyrics"]').trigger('click')
  expect(saveLyrics).toHaveBeenCalledWith(edited)
  await wrapper.get('[aria-label="Export score as PDF"]').trigger('click')
  await vi.waitFor(() => expect(exportPdf).toHaveBeenCalled())
  expect(exportPdf.mock.calls[0][0].version.measures[0].lyrics).toEqual(edited[0])
})

test('opening the lyrics editor previews the current playback bar on each visit', async () => {
  const playback = mockUsePianoPlayback()
  playback.position.value.measureIndex = 1
  playback.position.value.elapsedSeconds = 4
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveLyrics: vi.fn() },
    global: { stubs: { PianoScore: true } },
  })
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
  expect(wrapper.find('[aria-label="Replay bar 2"]').exists()).toBe(true)
  await wrapper.get('.score-actions button:nth-child(3)').trigger('click')
  playback.position.value.measureIndex = 0
  playback.position.value.elapsedSeconds = 0
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
  expect(wrapper.find('[aria-label="Replay bar 1"]').exists()).toBe(true)
})

test('test_ArrangementGrid_when_mounted_with_draft_then_resumes_editing_with_undo_to_saved_lyrics', async () => {
  // Arrange
  const arrangements = buildArrangementSet()
  const draftLyrics = arrangements.versions[1]!.measures.map(() => [{ startBeat: 1, text: '草稿' }])

  // Act
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements, chart: buildScoreMetadata(), saveLyrics: vi.fn(), draftLyrics },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })

  // Assert
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  expect(sheet.props('editingLyrics')).toBe(true)
  expect(sheet.props('draftLyrics')).toEqual(draftLyrics)
  await wrapper.get('[aria-label="Undo lyric edit"]').trigger('click')
  expect(sheet.props('draftLyrics')).not.toEqual(draftLyrics)
})

test('test_ArrangementGrid_when_draft_changes_or_edit_cancelled_then_emits_draft_change', async () => {
  // Arrange
  vi.stubGlobal('confirm', vi.fn(() => true))
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveLyrics: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
  const edited = sheet.props('draftLyrics').map(() => [{ startBeat: 1.5, text: '陪你' }])

  // Act
  sheet.vm.$emit('changeLyrics', edited)
  await nextTick()
  await wrapper.findAll('.score-actions button').find(button => button.text() === 'Cancel')!.trigger('click')

  // Assert
  expect(wrapper.emitted('draftChange')).toEqual([[edited], [null]])
  vi.unstubAllGlobals()
})

test('test_ArrangementGrid_when_lyric_typed_without_committing_then_emits_it_as_draft_until_edit_closes', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveLyrics: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
  const typed = sheet.props('draftLyrics').map(() => [{ startBeat: 1, text: '陪' }])

  // Act
  sheet.vm.$emit('typingLyrics', typed)
  await nextTick()
  await wrapper.findAll('.score-actions button').find(button => button.text() === 'Cancel')!.trigger('click')
  await nextTick()

  // Assert
  expect(wrapper.emitted('draftChange')).toEqual([[typed], [null]])
})

test('test_ArrangementGrid_when_typed_lyric_withdrawn_then_drafts_committed_edits_again', async () => {
  // Arrange
  const wrapper = await mountSuspended(ArrangementGrid, {
    props: { active: true, arrangements: buildArrangementSet(), chart: buildScoreMetadata(), saveLyrics: vi.fn() },
    global: { stubs: { PianoScore: { name: 'PianoScore', props: ['version', 'editingLyrics', 'draftLyrics'], template: '<div />' } } },
  })
  const sheet = wrapper.getComponent({ name: 'PianoScore' })
  await wrapper.get('[aria-label="Edit lyrics"]').trigger('click')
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
  expect(wrapper.emitted('draftChange')).toEqual([[edited], [typed], [edited]])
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
