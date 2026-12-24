// @vitest-environment nuxt
import { afterEach, expect, test, vi } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import PianoScore from '../../components/PianoScore.vue'
import { buildAudioScoreFixture } from '../fixtures/audioScore'

/** Browser geometry is external to the component, so the stage and its controls are placed by hand. */
function placeStage(): HTMLElement {
  const stage = document.createElement('div')
  stage.setAttribute('data-workspace-scroll', '')
  const controls = document.createElement('header')
  controls.setAttribute('data-score-controls', '')
  stage.append(controls)
  document.body.append(stage)
  vi.spyOn(stage, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 800, 300))
  vi.spyOn(controls, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 40, 800, 110))
  return stage
}
afterEach(() => {
  document.body.replaceChildren()
  vi.restoreAllMocks()
})

test.each([
  // Choosing a note opens the panel and moves the page before the finger lifts.
  { condition: 'page_moved_under_the_finger', pressed: '.chord-zone', added: 0 },
  { condition: 'same_place', pressed: '.staff-zone', added: 1 },
])('test_PianoScore_when_a_tap_ends_on_an_empty_staff_then_adds_a_note_only_if_it_began_there ($condition)', async ({ pressed, added }) => {
  // Arrange
  const version = { measures: [{ index: 0, lyrics: [], staves: (['treble', 'bass'] as const).map(id => ({ id, clef: id, voices: [{ id: id + '-1', events: [{ startBeat: 1, durationBeats: 4 as const, notes: [] }] }] })) }] }
  const bars = [{ index: 0, left: 0, treble: 50, bass: 150, step: 5, heads: [], positions: [{ beat: 1, x: 0 }, { beat: 5, x: 200 }] }]
  const wrapper = await mountSuspended(PianoScore, {
    props: {
      title: 'Tap fixture', tempo: 120, version, editingLyrics: true, draftLyrics: [[]], showPlaybackPosition: false,
      playbackPosition: { elapsedSeconds: 0, totalDurationSeconds: 2, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] },
    },
    global: { stubs: { PianoScoreSystem: { setup: () => ({ bars }), template: '<div><slot name="lyrics" :anchors="[]" :bars="bars" /></div>' }, ScoreLyricEditor: true } },
  })

  // Act
  await wrapper.get(pressed).trigger('pointerdown', { pointerType: 'touch' })
  await wrapper.get('.staff-zone').trigger('click', { detail: 1 })

  // Assert
  expect(wrapper.emitted('editScore') ?? []).toHaveLength(added)
  wrapper.unmount()
})

test.each([
  { condition: 'mostly_below', top: 260, scrolled: [{ top: 100, left: 0, behavior: 'smooth' }] },
  { condition: 'mostly_in_view', top: 180, scrolled: [] },
])('test_PianoScore_when_editing_starts_in_the_studio_then_shows_the_row_only_if_needed ($condition)', async ({ top, scrolled }) => {
  // Arrange
  const stage = placeStage()
  const mock_scroll = vi.spyOn(stage, 'scrollTo').mockImplementation(() => {})
  const { version } = buildAudioScoreFixture()
  const wrapper = await mountSuspended(PianoScore, {
    attachTo: stage,
    props: {
      title: 'Editing fixture', tempo: 120, version, exact: true, showPlaybackPosition: false, draftLyrics: version.measures.map(() => []),
      playbackPosition: { elapsedSeconds: 0, totalDurationSeconds: 8, progress: 0, measureIndex: 0, measureProgress: 0, beat: 1, activeEventIds: [] },
    },
    global: { stubs: { PianoScoreSystem: true } },
  })
  vi.spyOn(wrapper.get('.system-row').element, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, top, 800, 300))

  // Act
  await wrapper.setProps({ editingLyrics: true })
  await wrapper.vm.$nextTick()

  // Assert
  expect(mock_scroll.mock.calls.flat()).toEqual(scrolled)
  wrapper.unmount()
})
