import { expect, test } from 'vitest'
import { keyStyle, trackStyle } from '../../../shared/roll/keyArt'
import { keyLeft } from '../../../shared/roll/keyboard'

const A0 = 21
const C4 = 60
const C_SHARP_4 = 61
const E4 = 64
const C8 = 108

function readCorners(midi: number): { x: number, y: number }[] {
  const points = /polygon\((.+)\)/.exec(keyStyle(midi)['--shape'])![1]!.split(', ')
  return points.map(point => {
    const [x, y] = point.split(' ').map(value => parseFloat(value))
    return { x: x!, y: y! }
  })
}

test.each([
  ['the lowest key', A0, 1],
  ['the highest key', C8, -1],
])('test_keyStyle_when_key_is_%s_then_its_front_leans_towards_the_player', (_, midi, direction) => {
  // Act
  const [topLeft, topRight, , bottomRight, bottomLeft] = readCorners(midi)

  // Assert
  expect(Math.sign(bottomLeft!.x - topLeft!.x)).toBe(direction)
  expect(Math.sign(bottomRight!.x - topRight!.x)).toBe(direction)
  expect(topRight!.x - topLeft!.x).toBeCloseTo(62.5)
})

test('test_keyStyle_when_key_is_in_the_middle_then_its_front_is_straight', () => {
  // Act
  const [topLeft, , , , bottomLeft] = readCorners(E4)

  // Assert
  expect(Math.abs(bottomLeft!.x - topLeft!.x)).toBeLessThan(2)
})

test.each([
  ['white', C4, 1.6],
  ['black', C_SHARP_4, 0.92],
])('test_keyStyle_when_key_is_%s_then_shows_the_part_of_the_picture_around_it', (_, midi, slice) => {
  // Act
  const style = keyStyle(midi)

  // Assert: a background position is a share of what does not fit.
  const sliceLeft = parseFloat(style['--at']) / 100 * (52 - slice)
  const keyMiddle = (parseFloat(style.left) + parseFloat(style.width) / 2) / 100 * 52
  expect(parseFloat(style['--zoom'])).toBeCloseTo(5200 / slice)
  expect(sliceLeft + slice / 2).toBeCloseTo(keyMiddle)
  expect(keyMiddle).toBeCloseTo(keyLeft(midi) + 0.5)
})

test('test_trackStyle_when_window_is_given_then_widens_and_slides_the_keyboard', () => {
  // Act & Assert
  expect(trackStyle({ start: 13, whites: 26 })).toEqual({ width: '200%', transform: 'translateX(-25%)' })
  expect(trackStyle(undefined)).toBeUndefined()
})
