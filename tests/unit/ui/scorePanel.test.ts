import { expect, test } from 'vitest'
import { constrainPanel, placePanel } from '../../../shared/ui/scorePanel'

const area = { left: 10, top: 180, right: 1190, bottom: 810 }
const panel = { width: 304, height: 346 }

test('test_placePanel_when_space_on_both_sides_then_prefers_right_and_points_to_note', () => {
  // Arrange
  const note = { left: 520, right: 538, top: 395, bottom: 405 }
  // Act
  const result = placePanel(note, panel, area)
  // Assert
  expect(result.left).toBe(554)
  expect(result.side).toBe('right')
  expect(result.top + result.arrowY!).toBe(400)
})

test('test_placePanel_when_near_bottom_right_then_opens_left_inside_viewport', () => {
  // Arrange
  const note = { left: 1070, right: 1088, top: 775, bottom: 785 }
  // Act
  const result = placePanel(note, panel, area)
  // Assert
  expect(result.left + panel.width).toBe(1054)
  expect(result.top + panel.height).toBe(area.bottom)
  expect(result.side).toBe('left')
  expect(result.top + result.arrowY!).toBe(780)
})

test('test_placePanel_when_anchor_spans_sheet_then_uses_vertical_space', () => {
  // Arrange
  const target = { left: 50, right: 1150, top: 190, bottom: 230 }
  // Act
  const result = placePanel(target, panel, area)
  // Assert
  expect(result.top).toBeGreaterThan(target.bottom)
  expect(result.left).toBe(448)
  expect(result.side).toBeUndefined()
})

test('test_constrainPanel_when_window_shrinks_then_moves_only_overflowing_axis', () => {
  // Arrange
  const position = { left: 700, top: 260 }
  // Act
  const result = constrainPanel(position, panel, { ...area, right: 870 })
  // Assert
  expect(result).toEqual({ left: 566, top: 260 })
})
