// @vitest-environment nuxt
import { expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PianoScore from '../../components/PianoScore.vue'
import type { ScoreMeasure, ScoreVersion } from '../../shared/arrangement/types'

test('test_PianoScore_when_system_is_clicked_then_emits_exact_measure_position', async () => {
  // Arrange
  const wrapper = await mountSuspended(PianoScore, {
    props: {
      title: 'Seek fixture',
      version: buildVersion(),
      playbackPosition: {
        elapsedSeconds: 0,
        totalDurationSeconds: 8,
        progress: 0,
        measureIndex: 0,
        measureProgress: 0,
        beat: 1,
        activeEventIds: [],
      },
      showPlaybackPosition: true,
    },
    global: {
      stubs: {
        PianoScoreSystem: { template: '<div />' },
      },
    },
  })
  const system = wrapper.get('.system-row')
  system.element.getBoundingClientRect = () => ({
    left: 0,
    right: 1000,
    top: 0,
    bottom: 200,
    width: 1000,
    height: 200,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  })

  // Act
  await system.trigger('click', { clientX: 375 })

  // Assert
  expect(wrapper.emitted('seekMeasure')).toEqual([[1, 0.5]])
})

test.each([
  { condition: 'behind_toolbar', top: 170, bottom: 420, shouldScroll: true },
  { condition: 'below_scroll_area', top: 430, bottom: 680, shouldScroll: true },
  { condition: 'fully_visible', top: 220, bottom: 470, shouldScroll: false },
  { condition: 'editing_same_line', top: 430, bottom: 680, editing: true, shouldScroll: false },
  { condition: 'editing_next_line', top: 430, bottom: 680, editing: true, nextBar: 4, shouldScroll: true },
])('test_PianoScore_when_playback_row_changes_then_scrolls_only_as_needed ($condition)', async ({
  top, bottom, editing = false, nextBar = 1, shouldScroll,
}) => {
  // Arrange: browser geometry is external to the component.
  const container = document.createElement('div')
  container.setAttribute('data-workspace-scroll', '')
  const controls = document.createElement('header')
  controls.setAttribute('data-score-controls', '')
  container.append(controls)
  document.body.append(container)
  vi.spyOn(container, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 100, 1000, 500))
  vi.spyOn(controls, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 112, 1000, 88))
  const position = { elapsedSeconds: 0, totalDurationSeconds: 8, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] }
  const wrapper = await mountSuspended(PianoScore, {
    attachTo: container,
    props: {
      title: 'Scroll fixture', version: buildVersion(8), playbackPosition: position,
      showPlaybackPosition: true, editingLyrics: editing,
    },
    global: { stubs: { PianoScoreSystem: true } },
  })
  const row = wrapper.findAll('.system-row')[nextBar === 4 ? 1 : 0]!.element as HTMLElement
  vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 1000, bottom - top))
  const mock_scroll = vi.spyOn(row, 'scrollIntoView').mockImplementation(() => {})
  try {
    // Act
    await wrapper.setProps({ playbackPosition: { ...position, measureIndex: nextBar } })
    await wrapper.vm.$nextTick()
    // Assert
    expect(mock_scroll).toHaveBeenCalledTimes(shouldScroll ? 1 : 0)
    if (shouldScroll) expect(mock_scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'center' })
  } finally {
    wrapper.unmount()
    container.remove()
    vi.restoreAllMocks()
  }
})

function buildVersion(count = 4): ScoreVersion {
  return {
    level: 'rich',
    measures: Array.from({ length: count }, (_, index) => buildMeasure(index)),
  }
}

function buildMeasure(index: number): ScoreMeasure {
  return {
    sectionId: 'test',
    sectionLabel: '',
    index,
    chordSymbols: [],
    lyrics: [],
    intensity: 'medium',
    staves: [
      {
        id: 'treble',
        clef: 'treble',
        voices: [{
          id: 'treble-1',
          events: [{ startBeat: 1, durationBeats: 4, notes: [{ pitch: 'C4' }] }],
        }],
      },
      {
        id: 'bass',
        clef: 'bass',
        voices: [{
          id: 'bass-1',
          events: [{ startBeat: 1, durationBeats: 4, notes: [{ pitch: 'C3' }] }],
        }],
      },
    ],
  }
}

test('test_PianoScore_when_editing_multiple_bars_then_shows_chord_and_pedal_hints_once_per_line', async () => {
  // Arrange
  const version = buildVersion(8)
  const bars = version.measures.map((_, index) => ({
    index, left: 0, treble: 50, bass: 150, step: 5, heads: [], positions: [{ beat: 1, x: 0 }, { beat: 5, x: 200 }],
  }))

  // Act
  const wrapper = await mountSuspended(PianoScore, {
    props: {
      title: 'Hints', version, editingLyrics: true, draftLyrics: version.measures.map(() => []), showPlaybackPosition: false,
      playbackPosition: { elapsedSeconds: 0, totalDurationSeconds: 16, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] },
    },
    global: {
      stubs: {
        PianoScoreSystem: {
          props: ['system'], setup: () => ({ bars }),
          template: '<div><slot name="lyrics" :anchors="[]" :bars="bars.slice(system.startMeasureIndex, system.startMeasureIndex + system.measures.length)" /></div>',
        },
        ScoreLyricEditor: true,
      },
    },
  })

  // Assert
  const lines = wrapper.findAll('.system-row')
  expect(lines).toHaveLength(2)
  for (const line of lines) {
    expect(line.findAll('.chord-zone')).toHaveLength(4)
    expect(line.findAll('.chord-zone span').map(label => label.text())).toEqual(['＋ Chord'])
    expect(line.findAll('[aria-label="Add pedal"]').map(button => button.text())).toEqual(['Ped.'])
  }
  wrapper.unmount()
})
