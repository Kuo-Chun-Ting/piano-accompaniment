// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import ScorePedalLane from '../../components/ScorePedalLane.vue'
import type { ScoreEditor } from '../../composables/useScoreEditor'

function laneWithPedal() {
  const select = vi.fn()
  const pedal = vi.fn()
  const editor = {
    select, pedal, pedalSuggestion: () => undefined,
    pedals: [{ startBeatOffset: 1, endBeatOffset: 3 }],
  } as unknown as ScoreEditor
  const bars = [{ index: 0, left: 0, treble: 50, bass: 150, step: 5, heads: [], positions: [{ beat: 1, x: 0 }, { beat: 5, x: 160 }] }]
  const wrapper = mount(ScorePedalLane, { props: { bars, editor, length: 4 } })
  const lane = wrapper.get<HTMLElement>('.pedal-lane')
  lane.element.setPointerCapture = vi.fn()
  return { wrapper, lane, select, pedal }
}

function finger(clientX: number, pointerId = 7) {
  return { pointerType: 'touch', pointerId, isPrimary: pointerId === 7, clientX, button: 0 }
}

// The pedal spans x=40 to x=120. Each handle is 18px wide and sits inside its edge.
test.each([
  { edge: 'start', x: 49, slip: 2 },
  { edge: 'end', x: 111, slip: -2 },
])('test_ScorePedalLane_when_finger_slips_then_selects_only_after_release_without_editing ($edge)', async ({ edge, x, slip }) => {
  // Arrange
  const { wrapper, lane, select, pedal } = laneWithPedal()

  // Act
  await wrapper.get('.handle.' + edge).trigger('pointerdown', finger(x))
  await lane.trigger('pointermove', finger(x + slip))

  // Assert: opening the panel earlier scrolls the score under the finger.
  expect(select).not.toHaveBeenCalled()
  await lane.trigger('pointerup', finger(x + slip))
  expect(select).toHaveBeenCalledWith({ kind: 'pedal', index: 0 })
  expect(pedal).not.toHaveBeenCalled()
  wrapper.unmount()
})

test.each([
  { edge: 'start', x: 49, delta: 24, start: 1.5, end: 3 },
  { edge: 'end', x: 111, delta: -24, start: 1, end: 2.5 },
])('test_ScorePedalLane_when_dragging_then_snaps_from_the_grabbed_edge_and_keeps_the_other_fixed ($edge)', async ({ edge, x, delta, start, end }) => {
  // Arrange
  const { wrapper, lane, pedal } = laneWithPedal()
  await wrapper.get('.handle.' + edge).trigger('pointerdown', finger(x))

  // Act
  await lane.trigger('pointermove', finger(x + delta))
  await lane.trigger('pointerup', finger(x + delta))

  // Assert
  expect(pedal).toHaveBeenCalledExactlyOnceWith(0, { startBeatOffset: start, endBeatOffset: end })
  wrapper.unmount()
})

test('test_ScorePedalLane_when_another_finger_lifts_and_the_drag_is_cancelled_then_leaves_the_score_alone', async () => {
  // Arrange
  const { wrapper, lane, select, pedal } = laneWithPedal()
  await wrapper.get('.handle.start').trigger('pointerdown', finger(49))

  // Act
  await lane.trigger('pointermove', finger(71))
  await lane.trigger('pointerup', finger(100, 8))
  await lane.trigger('pointercancel', finger(71))

  // Assert
  expect(select).not.toHaveBeenCalled()
  expect(pedal).not.toHaveBeenCalled()
  expect(wrapper.get<HTMLElement>('.segment').element.style.left).toBe('40px')
  wrapper.unmount()
})
