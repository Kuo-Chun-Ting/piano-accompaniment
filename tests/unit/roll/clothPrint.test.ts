import { expect, test } from 'vitest'
import { fitTiles, readSlices, splitWords } from '../../../shared/roll/cloth/clothPrint'

test.each([
  ['English', 'Paste a link', ['Paste', 'a', 'link']],
  ['Chinese', '貼上 YouTube 連結', ['貼', '上', 'YouTube', '連', '結']],
  ['blank', '  \n ', []],
])('test_splitWords_when_text_is_%s_then_finds_the_pieces_that_can_wrap', (_, text, expected) => {
  // Act & Assert
  expect(splitWords(text).map(({ from, to }) => text.slice(from, to))).toEqual(expected)
})

test('test_fitTiles_when_edge_is_not_a_whole_number_of_tiles_then_stretches_them_evenly', () => {
  // Act & Assert
  expect(fitTiles(100, 30)).toEqual([0, 100 / 3, 200 / 3].map(at => ({ at, size: 100 / 3 })))
  expect(fitTiles(10, 30)).toEqual([{ at: 0, size: 10 }])
})

test('test_readSlices_when_frame_is_filled_then_keeps_the_middle', () => {
  // Act & Assert
  expect(readSlices('72 fill')).toEqual({ top: 72, right: 72, bottom: 72, left: 72, fill: true })
  expect(readSlices('10 20')).toEqual({ top: 10, right: 20, bottom: 10, left: 20, fill: false })
})
