import { expect, test } from 'vitest'
import { createSheet, shapeSheet, type SheetSize } from '../../../shared/roll/cloth/clothSheet'

const SIZE: SheetSize = { width: 800, height: 600, roller: 20, lower: 24, bolt: true }

function readPoint(sheet: ReturnType<typeof createSheet>, row: number, column: number) {
  const at = row * sheet.columns + column
  return { x: sheet.positions[at * 3]!, y: sheet.positions[at * 3 + 1]!, z: sheet.positions[at * 3 + 2]!, along: sheet.cloth[at * 2 + 1]! }
}

test('test_shapeSheet_when_hanging_still_then_lies_on_the_page_between_both_rollers', () => {
  // Arrange
  const sheet = createSheet(9, 5)

  // Act
  shapeSheet(sheet, SIZE, { shown: 600, paid: 0 })

  // Assert
  const top = readPoint(sheet, sheet.hangs.from, 0)
  const bottom = readPoint(sheet, sheet.hangs.to, 8)
  expect(top).toMatchObject({ x: -400, y: 0, z: 0, along: 0 })
  expect(bottom).toMatchObject({ x: 400, y: -600, z: 0, along: 600 })
})

test('test_shapeSheet_when_falling_then_shows_the_lower_end_of_the_cloth_first', () => {
  // Arrange
  const sheet = createSheet(9, 5)

  // Act
  shapeSheet(sheet, SIZE, { shown: 150, paid: 450 })

  // Assert
  expect(readPoint(sheet, sheet.hangs.from, 0)).toMatchObject({ y: 0, along: 450 })
  expect(readPoint(sheet, sheet.hangs.to, 0)).toMatchObject({ y: -150, along: 600 })
})

test('test_shapeSheet_when_cloth_is_wound_then_touches_the_roller_without_slipping', () => {
  // Arrange
  const sheet = createSheet(9, 5)

  // Act
  shapeSheet(sheet, SIZE, { shown: 600, paid: 90 })

  // Assert: a quarter turn above the line where the cloth leaves the roller.
  const over = readPoint(sheet, 0, 0)
  expect(over.y).toBeCloseTo(20)
  expect(over.z).toBeCloseTo(-20)
  expect(over.along).toBeCloseTo(90 - 20 * Math.PI / 2)
})

test('test_shapeSheet_when_the_end_swings_then_the_lower_roller_goes_with_it', () => {
  // Arrange
  const sheet = createSheet(3, 3)
  const bends = new Float32Array(sheet.hangRows * 3 * 3)
  for (let column = 0; column < 3; column++) bends[((sheet.hangRows - 1) * 3 + column) * 3 + 2] = 0.05

  // Act
  const end = shapeSheet(sheet, SIZE, { shown: 600, paid: 0, bends })

  // Assert
  expect(end.z).toBeCloseTo(40)
  expect(readPoint(sheet, sheet.hangs.to, 1).z).toBeCloseTo(40)
  expect(readPoint(sheet, sheet.rows - 1, 1).z).toBeCloseTo(40 - 24)
})
