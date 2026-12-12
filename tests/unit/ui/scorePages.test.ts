import { expect, test } from 'vitest'
import { findScorePage, paginateScore } from '../../../shared/ui/scorePages'

const row = (top: number, height = 100) => ({ top, bottom: top + height })

test('test_paginateScore_when_rows_exceed_a_page_then_breaks_between_rows_and_keeps_title_on_first_page', () => {
  // Arrange: a 150px title, then rows of 100px with 20px gaps.
  const rows = [row(150), row(270), row(390), row(510), row(630), row(750)]

  // Act
  const pages = paginateScore(rows, 400, 10)

  // Assert
  expect(pages).toEqual([
    { start: 0, end: 380, firstRow: 0 },
    { start: 380, end: 740, firstRow: 2 },
    { start: 740, end: 860, firstRow: 5 },
  ])
})

test('test_paginateScore_when_a_row_is_taller_than_a_page_then_gives_it_its_own_page', () => {
  // Arrange
  const rows = [row(0, 50), row(60, 500), row(570, 50)]

  // Act
  const pages = paginateScore(rows, 300, 0)

  // Assert
  expect(pages.map(page => page.firstRow)).toEqual([0, 1, 2])
})

test('test_paginateScore_when_no_rows_then_returns_no_pages', () => {
  // Act & Assert
  expect(paginateScore([], 400, 10)).toEqual([])
})

test('test_findScorePage_when_row_given_then_returns_page_that_contains_it', () => {
  // Arrange
  const pages = paginateScore([row(150), row(270), row(390), row(510), row(630), row(750)], 400, 10)

  // Act & Assert
  expect([0, 1, 2, 3, 4, 5].map(index => findScorePage(pages, index))).toEqual([0, 0, 1, 1, 1, 2])
})
