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
      tempo: 120,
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
      title: 'Scroll fixture', tempo: 120, version: buildVersion(8), playbackPosition: position,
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

/** Each bar is drawn 200 wide, so the fourth bar lies outside a phone. */
const stub_drawnRow = {
  template: '<div class="score-system"><svg width="800"><g v-for="n in 8" :key="n" class="vf-stave" /></svg></div>',
  mounted(this: { $el: HTMLElement }) {
    this.$el.querySelectorAll<SVGGElement>('.vf-stave').forEach((stave, i) => { stave.getBBox = () => new DOMRect(Math.floor(i / 2) * 200, 0, 200, 40) })
  },
}

test.each([
  { condition: 'next_row', nextBar: 4, paged: false, scrolls: 1 },
  { condition: 'behind_roll', nextBar: 4, paged: false, covered: true, scrolls: 0 },
  { condition: 'right_edge', nextBar: 3, paged: false, scrolls: 1 },
  { condition: 'next_row_on_a_page', nextBar: 4, paged: true, scrolls: 0 },
  { condition: 'right_edge_on_a_page', nextBar: 3, paged: true, scrolls: 0 },
])('test_PianoScore_when_pages_are_turned_for_it_then_never_scrolls_itself ($condition)', async ({ nextBar, paged, covered, scrolls }) => {
  // Arrange: browser geometry is external to the component.
  const stage = document.createElement('div')
  stage.setAttribute('data-workspace-scroll', '')
  Object.defineProperties(stage, { clientWidth: { value: 390 }, scrollWidth: { value: 800 } })
  document.body.append(stage)
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 390, 500))
  const mock_scroll = vi.spyOn(stage, 'scrollTo').mockImplementation(() => {})
  const position = { elapsedSeconds: 0, totalDurationSeconds: 8, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] }
  const wrapper = await mountSuspended(PianoScore, {
    attachTo: stage,
    props: { title: 'Page fixture', tempo: 120, version: buildVersion(8), playbackPosition: position, showPlaybackPosition: true, playing: true, exact: true, paged, covered },
    global: { stubs: { PianoScoreSystem: stub_drawnRow } },
  })
  vi.spyOn(wrapper.findAll('.system-row')[1]!.element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 600, 800, 300))

  // Act
  await wrapper.setProps({ playbackPosition: { ...position, measureIndex: nextBar, measureProgress: 0.5 } })
  await wrapper.vm.$nextTick()

  // Assert
  expect(mock_scroll).toHaveBeenCalledTimes(scrolls)
  if (covered) {
    await wrapper.setProps({ covered: false, playing: false })
    await wrapper.vm.$nextTick()
    expect(mock_scroll).toHaveBeenCalledTimes(1)
  }
  wrapper.unmount()
  stage.remove()
  vi.restoreAllMocks()
})

function buildVersion(count = 4): ScoreVersion {
  return {
    measures: Array.from({ length: count }, (_, index) => buildMeasure(index)),
  }
}

function buildMeasure(index: number): ScoreMeasure {
  return {
    index,
    lyrics: [],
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
      title: 'Hints', tempo: 120, version, editingLyrics: true, draftLyrics: version.measures.map(() => []), showPlaybackPosition: false,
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

test.each([
  { condition: 'no_practice_tempo', practiceTempo: undefined, marking: '♩ = 96' },
  { condition: 'practice_tempo', practiceTempo: 72, marking: '♩ = 72' },
])('test_PianoScore_when_tempo_is_marked_then_shows_only_the_current_one ($condition)', async ({ practiceTempo, marking }) => {
  // Arrange & Act
  const wrapper = await mountMarking({ practiceTempo })

  // Assert
  expect(wrapper.get('.score-marking').text()).toBe(marking)
  wrapper.unmount()
})

test('test_PianoScore_when_editing_at_a_practice_tempo_then_the_mark_opens_the_original_one', async () => {
  // Arrange
  const wrapper = await mountMarking({ practiceTempo: 72, editingLyrics: true, draftLyrics: [[]] })
  try {
    const marking = wrapper.get('.score-marking')

    // Act
    await marking.get('button').trigger('click')

    // Assert
    expect(marking.text()).toBe('♩ = 72')
    expect(document.querySelector<HTMLInputElement>('.editor input[type=number]')!.value).toBe('96')
  } finally { wrapper.unmount() }
})

function mountMarking(props: { practiceTempo?: number, editingLyrics?: boolean, draftLyrics?: [][] }) {
  return mountSuspended(PianoScore, {
    props: {
      title: 'Marking', tempo: 96, version: buildVersion(1), exact: true, showPlaybackPosition: false, ...props,
      playbackPosition: { elapsedSeconds: 0, totalDurationSeconds: 4, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] },
    },
    global: { stubs: { PianoScoreSystem: true } },
  })
}

test('test_PianoScore_when_previewing_a_seek_then_only_the_handle_moves', async () => {
  // Arrange
  const playbackPosition = { elapsedSeconds: 1, totalDurationSeconds: 16, progress: .0625, measureIndex: 0, measureProgress: .5, beat: 3, activeEventIds: [] }
  const wrapper = await mountSuspended(PianoScore, {
    props: { title: 'Seek', tempo: 120, version: buildVersion(8), playbackPosition, showPlaybackPosition: true, exact: true },
    global: { stubs: { PianoScoreSystem: stub_drawnRow } },
  })
  try {
    await wrapper.setProps({ playbackPosition: { ...playbackPosition, measureProgress: .25 } })
    await wrapper.vm.$nextTick()
    const handle = wrapper.get<HTMLInputElement>('.system-progress')
    const left = wrapper.get<HTMLElement>('.playhead').element.style.left

    // Act
    handle.element.value = '.8'
    await handle.trigger('input')

    // Assert
    expect(handle.element.valueAsNumber).toBeCloseTo(.8)
    expect(wrapper.get<HTMLElement>('.playhead').element.style.left).toBe(left)
    expect(wrapper.emitted('seekMeasure')).toBeUndefined()
    await handle.trigger('change')
    expect(wrapper.emitted('seekMeasure')).toHaveLength(1)
  } finally { wrapper.unmount() }
})

test('test_PianoScore_when_stopped_behind_the_room_then_returns_to_the_top_on_reveal_only', async () => {
  // Arrange
  const stage = document.createElement('div')
  stage.setAttribute('data-workspace-scroll', '')
  document.body.append(stage)
  const scroll = vi.spyOn(stage, 'scrollTo').mockImplementation(() => {})
  const position = { elapsedSeconds: 8, totalDurationSeconds: 16, progress: .5, measureIndex: 4, measureProgress: 0, beat: 1, activeEventIds: [] }
  const wrapper = await mountSuspended(PianoScore, {
    attachTo: stage,
    props: { title: 'Return', tempo: 120, version: buildVersion(8), playbackPosition: position, showPlaybackPosition: true, exact: true },
    global: { stubs: { PianoScoreSystem: stub_drawnRow } },
  })
  try {
    // Act
    await wrapper.setProps({ covered: true })
    await wrapper.setProps({ showPlaybackPosition: false, playbackPosition: { ...position, elapsedSeconds: 0, progress: 0, measureIndex: 0 } })
    // Assert
    expect(scroll).not.toHaveBeenCalled()
    await wrapper.setProps({ covered: false })
    await wrapper.vm.$nextTick()
    expect(scroll).toHaveBeenCalledExactlyOnceWith({ top: 0, left: 0 })
    await wrapper.setProps({ covered: true })
    await wrapper.setProps({ covered: false })
    await wrapper.vm.$nextTick()
    expect(scroll).toHaveBeenCalledTimes(1)
  } finally {
    wrapper.unmount()
    scroll.mockRestore()
    stage.remove()
  }
})
