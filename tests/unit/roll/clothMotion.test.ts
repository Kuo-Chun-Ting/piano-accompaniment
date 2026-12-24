import { expect, test } from 'vitest'
import { DataUtils } from 'three'
import { layBends, motionSeconds, readCloth, travelAt, type ClothHeader } from '../../../shared/roll/cloth/clothMotion'

const HEADER: ClothHeader = {
  fps: 2,
  parts: {
    fall: { offset: 0, frames: 2, rows: 2, columns: 2 }, rise: { offset: 24, frames: 2, rows: 2, columns: 2 }, rest: { offset: 48, frames: 1, rows: 2, columns: 2 },
  },
  travel: { fall: [0, 1], rise: [0, 0.5] },
}

/** Every point of a frame stands out by the same amount, except the last row of the fall. */
function buildCloth() {
  const values = [
    ...Array<number>(12).fill(0), ...[0, 0, 0.5, 0, 0, 0.5, 0, 0, 1, 0, 0, 1],
    ...Array<number>(24).fill(0.25), ...Array<number>(12).fill(0.125),
  ]
  return readCloth(HEADER, new Uint16Array(values.map(value => DataUtils.toHalfFloat(value))).buffer)
}

test('test_travelAt_when_time_runs_then_moves_between_frames_and_stays_at_the_end', () => {
  // Arrange
  const cloth = buildCloth()

  // Act
  const travelled = [0, 0.25, 0.5, 9].map(seconds => travelAt(cloth, 'fall', seconds))

  // Assert
  expect(travelled).toEqual([0, 0.5, 1, 1])
  expect(motionSeconds(cloth, 'fall')).toBe(1)
})

test('test_layBends_when_between_frames_and_rows_then_blends_both', () => {
  // Arrange
  const cloth = buildCloth()
  const out = new Float32Array(3 * 3 * 1)

  // Act: halfway between the two frames, at the top, the middle and the bottom.
  layBends(cloth, 'fall', 0.25, [0.5], [0, 0.5, 1], out)

  // Assert
  expect([out[2], out[5], out[8]].map(value => Number(value!.toFixed(3)))).toEqual([0.25, 0.375, 0.5])
})

test('test_layBends_when_part_is_the_rest_then_ignores_time', () => {
  // Arrange
  const out = new Float32Array(3)

  // Act
  layBends(buildCloth(), 'rest', 5, [0], [1], out)

  // Assert
  expect([...out]).toEqual([0.125, 0.125, 0.125])
})
