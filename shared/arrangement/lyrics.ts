import type { ScoreLyricCue } from './types'

export type LyricPosition = { measureIndex: number, beat: number }
export type LyricSelection = { start: number, end: number }
export type LyricFocus = LyricPosition & LyricSelection
export type LyricAnchor = LyricPosition & { x: number, endX: number }

const SLOTS_PER_MEASURE = 8

export function lyricSlot(position: LyricPosition): number {
  return position.measureIndex * SLOTS_PER_MEASURE + (position.beat - 1) * 2
}

export function lyricPosition(slot: number): LyricPosition {
  return { measureIndex: Math.floor(slot / SLOTS_PER_MEASURE), beat: 1 + (slot % SLOTS_PER_MEASURE) / 2 }
}

function lyricSeparator(first: ScoreLyricCue, second: ScoreLyricCue): string {
  return second.wordLink ?? second.joinPrevious ?? (
    /[\p{Script=Latin}\d’']$/u.test(first.text) && /^[\p{Script=Latin}\d]/u.test(second.text) ? ' ' : ''
  )
}

function mergeCues(first: ScoreLyricCue, second: ScoreLyricCue): ScoreLyricCue {
  return { ...first, text: first.text + lyricSeparator(first, second) + second.text }
}

function latinBoundary(left: string, right: string): boolean {
  return /\p{Script=Latin}$/u.test(left) && /^\p{Script=Latin}/u.test(right)
}

export function hasLyricHyphen(right?: ScoreLyricCue, left?: ScoreLyricCue): boolean {
  if (!right) return false
  if (right.wordLink !== undefined) return true
  return !!left && (right.joinPrevious === '' || right.joinPrevious === '-') && latinBoundary(left.text, right.text)
}

function withoutSeparator(cue: ScoreLyricCue): ScoreLyricCue {
  const { wordLink, joinPrevious, ...plain } = cue
  return plain
}

function* wordBoundaries(lyrics: ScoreLyricCue[][], from: number, to: number) {
  let left: ScoreLyricCue | undefined
  const start = Math.max(0, Math.min(from, to))
  const end = Math.min(lyrics.length * SLOTS_PER_MEASURE - 1, Math.max(from, to))
  for (let slot = start; slot <= end; slot++) {
    const right = lyricAt(lyrics, slot)
    if (!right) continue
    if (left) {
      const linked = hasLyricHyphen(right, left)
      if (linked || latinBoundary(left.text, right.text)) yield { right, slot, linked }
    }
    left = right
  }
}

export function getWordLinkState(lyrics: ScoreLyricCue[][], from: number, to: number): { canJoin: boolean, canUnlink: boolean } {
  let canJoin = false
  let canUnlink = false
  for (const boundary of wordBoundaries(lyrics, from, to)) {
    if (boundary.linked) canUnlink = true
    else canJoin = true
  }
  return { canJoin, canUnlink }
}

export function setWordLinks(lyrics: ScoreLyricCue[][], from: number, to: number, linked: boolean): ScoreLyricCue[][] {
  let result = lyrics
  for (const boundary of wordBoundaries(lyrics, from, to)) {
    if (boundary.linked === linked) continue
    const cue = withoutSeparator(boundary.right)
    if (linked) cue.wordLink = ''
    result = replaceCue(result, boundary.slot, cue)
  }
  return result
}

export function normalizeMeasureLyrics(cues: ScoreLyricCue[]): ScoreLyricCue[] {
  const byBeat = new Map<number, ScoreLyricCue>()
  for (const cue of cues) {
    if (!cue.text.trim() || !Number.isFinite(cue.startBeat)) continue
    const startBeat = Math.max(1, Math.min(4.5, Math.round(cue.startBeat * 2) / 2))
    const previous = byBeat.get(startBeat)
    byBeat.set(startBeat, previous ? mergeCues(previous, cue) : { ...cue, startBeat })
  }
  return [...byBeat.values()].sort((a, b) => a.startBeat - b.startBeat)
}

export function normalizeLyrics(lyrics: ScoreLyricCue[][]): ScoreLyricCue[][] {
  return lyrics.map(normalizeMeasureLyrics)
}

export function areLyricsEqual(first: ScoreLyricCue[][], second: ScoreLyricCue[][]): boolean {
  if (first === second) return true
  if (first.length !== second.length) return false
  let previous: ScoreLyricCue | undefined
  for (const [i, bar] of first.entries()) {
    const other = second[i]!
    if (bar.length !== other.length) return false
    for (const [j, cue] of bar.entries()) {
      const candidate = other[j]!
      if (cue.startBeat !== candidate.startBeat || cue.text !== candidate.text) return false
      if (previous && cue !== candidate && (
        lyricSeparator(previous, cue) !== lyricSeparator(previous, candidate)
        || hasLyricHyphen(cue, previous) !== hasLyricHyphen(candidate, previous)
      )) return false
      previous = cue
    }
  }
  return true
}

export function lyricAt(lyrics: ScoreLyricCue[][], slot: number): ScoreLyricCue | undefined {
  const { measureIndex, beat } = lyricPosition(slot)
  return lyrics[measureIndex]?.find(cue => cue.startBeat === beat)
}

function replaceCue(lyrics: ScoreLyricCue[][], slot: number, cue?: ScoreLyricCue): ScoreLyricCue[][] {
  const { measureIndex, beat } = lyricPosition(slot)
  const current = lyrics[measureIndex]
  if (!current) return lyrics
  const bar = current.filter(item => item.startBeat !== beat)
  if (cue) bar.push({ ...cue, startBeat: beat })
  const result = lyrics.slice()
  result[measureIndex] = bar.sort((a, b) => a.startBeat - b.startBeat)
  return result
}

export function setLyricText(lyrics: ScoreLyricCue[][], slot: number, text: string): ScoreLyricCue[][] {
  const current = lyricAt(lyrics, slot)
  const value = text.replace(/[\r\n]+/g, ' ').trim()
  if (value === (current?.text ?? '')) return lyrics
  let edited = value ? { ...current, startBeat: lyricPosition(slot).beat, text: value } : undefined
  const next = adjacentCue(lyrics, slot, 1)
  let result = lyrics
  if (current && edited) {
    const previous = adjacentCue(lyrics, slot, -1)?.cue
    edited = preserveEditedBoundary(previous, current, previous, edited)
    if (next) {
      const following = preserveEditedBoundary(current, next.cue, edited, next.cue)
      if (following !== next.cue) result = replaceCue(result, next.slot, following)
    }
  } else if (next && (next.cue.wordLink !== undefined || next.cue.joinPrevious !== undefined)) {
    result = replaceCue(result, next.slot, withoutSeparator(next.cue))
  }
  return replaceCue(result, slot, edited)
}

export function adjacentCue(lyrics: ScoreLyricCue[][], from: number, direction: -1 | 1): { slot: number, cue: ScoreLyricCue } | undefined {
  for (let slot = from + direction; slot >= 0 && slot < lyrics.length * SLOTS_PER_MEASURE; slot += direction) {
    const cue = lyricAt(lyrics, slot)
    if (cue) return { slot, cue }
  }
}

// Old scores also used an empty separator between Chinese characters. Keep its
// original meaning when an edit changes the scripts on either side.
function preserveEditedBoundary(
  left: ScoreLyricCue | undefined, right: ScoreLyricCue, editedLeft: ScoreLyricCue | undefined, editedRight: ScoreLyricCue,
): ScoreLyricCue {
  const linked = hasLyricHyphen(right, left)
  if (linked === hasLyricHyphen(editedRight, editedLeft)) return editedRight
  const cue = withoutSeparator(editedRight)
  if (linked) cue.wordLink = right.joinPrevious === '-' ? '-' : ''
  return cue
}

export function movingRange(text: string, selection: LyricSelection, direction: number): LyricSelection {
  const range = direction > 0 ? { start: selection.start, end: text.length } : { start: 0, end: selection.end }
  return range.start === range.end ? { start: 0, end: text.length } : range
}

export function canMoveTo(lyrics: ScoreLyricCue[][], from: number, to: number): boolean {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || to < 0 || to >= lyrics.length * SLOTS_PER_MEASURE) return false
  const direction = Math.sign(to - from)
  for (let slot = from + direction; slot !== to; slot += direction) {
    if (lyricAt(lyrics, slot)) return false
  }
  return true
}

function splitCue(cue: ScoreLyricCue, cut: number): [ScoreLyricCue | undefined, ScoreLyricCue | undefined] {
  const left = cue.text.slice(0, cut).trimEnd()
  const right = cue.text.slice(cut).trimStart()
  if (!left) return [undefined, cue]
  if (!right) return [cue, undefined]
  const joinPrevious = cue.text.slice(left.length, cue.text.length - right.length)
  if (!joinPrevious) {
    const leftWord = left.replace(/-$/, '')
    const rightWord = right.replace(/^-/, '')
    if (latinBoundary(leftWord, rightWord) && !(left.endsWith('-') && right.startsWith('-'))) {
      const wordLink = left === leftWord && right === rightWord ? '' : '-'
      return [{ ...cue, text: leftWord }, { startBeat: cue.startBeat, text: rightWord, wordLink }]
    }
  }
  return [{ ...cue, text: left }, { startBeat: cue.startBeat, text: right, joinPrevious }]
}

export function moveLyrics(
  lyrics: ScoreLyricCue[][], from: number, to: number, selection: LyricSelection,
): { lyrics: ScoreLyricCue[][], selection: LyricSelection } | null {
  const cue = lyricAt(lyrics, from)
  if (!cue || !canMoveTo(lyrics, from, to)) return null
  const later = to > from
  const range = movingRange(cue.text, selection, to - from)
  if (!cue.text.slice(range.start, range.end).trim()) return null
  const [left, right] = splitCue(cue, later ? range.start : range.end)
  const moving = later ? right : left
  if (!moving) return null
  const target = lyricAt(lyrics, to)
  const merged = !target ? moving : later ? mergeCues(moving, target) : mergeCues(target, moving)
  const start = later ? 0 : merged.text.length - moving.text.length
  const remaining = replaceCue(lyrics, from, later ? left : right)
  return {
    lyrics: replaceCue(remaining, to, merged),
    selection: { start, end: start + moving.text.length },
  }
}
