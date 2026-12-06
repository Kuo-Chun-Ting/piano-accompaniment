import { expect, test } from 'vitest'
import { areLyricsEqual, getWordLinkState, hasLyricHyphen, moveLyrics, normalizeLyrics, setLyricText, setWordLinks } from '../../../shared/arrangement/lyrics'
import type { ScoreLyricCue } from '../../../shared/arrangement/types'

const cue = (startBeat: number, text: string): ScoreLyricCue => ({ startBeat, text })

test('joins the English words at selected boundaries across empty beats and bars', () => {
  const lyrics = [[cue(4.5, 'I for')], [cue(1.5, 'ev'), cue(2, 'er wonder'), cue(2.5, '我')]]
  expect(getWordLinkState(lyrics, 11, 7)).toEqual({ canJoin: true, canUnlink: false })
  const linked = setWordLinks(lyrics, 11, 7, true)
  expect(getWordLinkState(linked, 7, 11)).toEqual({ canJoin: false, canUnlink: true })
  expect(setWordLinks(linked, 7, 11, true)).toBe(linked)
  expect(setWordLinks(linked, 7, 7, false)).toBe(linked)
  expect(hasLyricHyphen(linked[1]![2], linked[1]![1])).toBe(false)
  const first = moveLyrics(linked, 9, 7, { start: 0, end: 2 })!
  const second = moveLyrics(first.lyrics, 10, 7, { start: 0, end: 2 })!
  expect(second.lyrics.map(bar => bar.map(item => item.text))).toEqual([['I forever'], ['wonder', '我']])
})

test('normalizes duplicate starts in their original order and skips empty cues', () => {
  expect(normalizeLyrics([[cue(2, '走'), cue(1, 'We'), cue(1, 'could'), cue(2, '過'), cue(3, ' ')]]))
    .toEqual([[cue(1, 'We could'), cue(2, '走過')]])
})

test.each([4, 5])('preserves a literal hyphen when splitting well-known at character %i', cut => {
  const split = moveLyrics([[cue(1, 'well-known')]], 0, 2, { start: cut, end: 10 })!
  expect(split.lyrics[0]!.map(item => item.text)).toEqual(['well', 'known'])
  expect(hasLyricHyphen(split.lyrics[0]![1], split.lyrics[0]![0])).toBe(true)
  const merged = moveLyrics(split.lyrics, 2, 0, { start: 0, end: 5 })!
  expect(merged.lyrics).toEqual([[cue(1, 'well-known')]])
})

test('keeps syllables linked through spelling edits until they are explicitly unlinked', () => {
  const split = moveLyrics([[cue(1, 'sometimes')]], 0, 1, { start: 4, end: 9 })!
  const edited = setLyricText(split.lyrics, 1, ' days ')
  expect(moveLyrics(edited, 1, 0, { start: 0, end: 4 })?.lyrics).toEqual([[cue(1, 'somedays')]])
  const unlinked = setWordLinks(edited, 0, 1, false)
  expect(moveLyrics(unlinked, 1, 0, { start: 0, end: 4 })?.lyrics).toEqual([[cue(1, 'some days')]])
  expect(setLyricText(edited, 1, '  more   days  ')[0]![1]!.text).toBe('more   days')
})

test('inserting a new lyric or deleting a linked syllable never transfers its relationship to a different neighbor', () => {
  const split = moveLyrics([[cue(1, 'somewhere')]], 0, 3, { start: 4, end: 9 })!
  const inserted = setLyricText(split.lyrics, 2, 'big')
  expect(getWordLinkState(inserted, 0, 3).canUnlink).toBe(false)
  expect(moveLyrics(inserted, 3, 2, { start: 0, end: 5 })?.lyrics).toEqual([[cue(1, 'some'), cue(2, 'big where')]])
  const removed = setLyricText(split.lyrics, 0, '')
  expect(setLyricText(removed, 0, 'big')).toEqual([[cue(1, 'big'), cue(2.5, 'where')]])
})

test('recognizes legacy separators using both adjacent languages and retains genuine links after editing', () => {
  const lyrics = [[cue(1, '我'), { ...cue(2, 'sing'), joinPrevious: '' }, { ...cue(3, 'ing'), joinPrevious: '' }]]
  expect(getWordLinkState(lyrics, 0, 2)).toEqual({ canJoin: false, canUnlink: false })
  expect(getWordLinkState(lyrics, 2, 4)).toEqual({ canJoin: false, canUnlink: true })
  const corrected = setLyricText(lyrics, 0, 'we')
  expect(getWordLinkState(corrected, 0, 2)).toEqual({ canJoin: true, canUnlink: false })
  const changed = setLyricText(corrected, 2, '唱')
  expect(getWordLinkState(changed, 2, 4)).toEqual({ canJoin: false, canUnlink: true })
})

test('compares lyrics by text, beat and effective word boundaries after moving out and back', () => {
  const separate = [[cue(4.5, 'some')], [cue(1, 'days')]]
  const merged = moveLyrics(separate, 8, 7, { start: 0, end: 4 })!
  const split = moveLyrics(merged.lyrics, 7, 8, merged.selection)!
  expect(areLyricsEqual(split.lyrics, separate)).toBe(true)
  const linked = setWordLinks(separate, 7, 8, true)
  expect(areLyricsEqual(linked, separate)).toBe(false)
  const legacy = [[cue(4.5, 'some')], [{ ...cue(1, 'days'), joinPrevious: '' }]]
  expect(areLyricsEqual(linked, legacy)).toBe(true)
  expect(areLyricsEqual(separate, [[cue(4.5, 'some')], [{ ...cue(1, 'days'), joinPrevious: '  ' }]])).toBe(false)
  expect(areLyricsEqual(separate, [[cue(4.5, 'some')], [cue(2, 'days')]])).toBe(false)
})

test.each([
  ['somewhere', 4, 'some', 'where'],
  ['some   place', 7, 'some', 'place'],
  ['我想陪你', 2, '我想', '陪你'],
])('restores the exact spelling and spacing of %s after a split, an independent edit and a reload', (text, cut, left, right) => {
  const split = moveLyrics([[cue(1, text)]], 0, 1, { start: cut, end: text.length })!
  expect(split.lyrics[0]!.map(item => item.text)).toEqual([left, right])
  const edited = setLyricText(split.lyrics, 7, '留')
  const restored = moveLyrics(JSON.parse(JSON.stringify(edited)), 1, 0, { start: 0, end: right.length })!
  expect(restored.lyrics).toEqual([[cue(1, text), cue(4.5, '留')]])
})

test('can reverse two successive splits in the same word independently', () => {
  const first = moveLyrics([[cue(1, 'somewhereover')]], 0, 1, { start: 4, end: 13 })!
  const second = moveLyrics(first.lyrics, 1, 2, { start: 5, end: 9 })!
  const restoredLeft = moveLyrics(second.lyrics, 1, 0, { start: 0, end: 5 })!
  const restoredAll = moveLyrics(restoredLeft.lyrics, 2, 0, { start: 0, end: 4 })!
  expect(restoredAll.lyrics).toEqual([[cue(1, 'somewhereover')]])
})

test('moves a suffix across a bar into an occupied start, preserves selection, and reverses the merge', () => {
  const before = [[cue(4.5, 'We could leave')], [cue(1, 'the lights')]]
  const merged = moveLyrics(before, 7, 8, { start: 9, end: 14 })!
  expect(merged.lyrics.map(bar => bar.map(item => item.text))).toEqual([['We could'], ['leave the lights']])
  expect(merged.selection).toEqual({ start: 0, end: 5 })
  const restored = moveLyrics(merged.lyrics, 8, 7, merged.selection)!
  expect(restored.lyrics.map(bar => bar.map(item => item.text))).toEqual([['We could leave'], ['the lights']])
  expect(before[0]![0]!.text).toBe('We could leave')
})

test('stops at a neighboring lyric and at the ends of the score', () => {
  const lyrics = [[cue(1, 'one'), cue(2, 'two')]]
  for (const [from, to] of [[0, -1], [0, 3], [2, 8]]) {
    expect(moveLyrics(lyrics, from!, to!, { start: 0, end: 3 })).toBeNull()
  }
})
